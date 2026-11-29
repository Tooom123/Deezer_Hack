#!/usr/bin/env bash
# Reproduce the retained CSV (run f22 -> submissions/2026-11-29_f22_tbv2.csv).
#
#   bash scripts/reproduce_final.sh            print the ordered list of steps (what ran, where, how long)
#   bash scripts/reproduce_final.sh final      machine 1, cwd data_challenge/: rebuild run f22 from the stored
#                                              per-row predictions (rank average + title-only run), score it on dev
#   bash scripts/reproduce_final.sh csv        laptop: write and validate the CSV from run f22 (data/runs/f22)
#
# The full chain needs the two GPU machines (48 vCPU, 2 x 96 GB GPU each) and about 12 hours; every step below is a
# committed script, launched with tools/gjob.sh (cwd data_challenge/, venv python, DC_PROCS=40, LGB_THREADS=44).
# Sets: rr_train (100,000 re-ranker queries), dev, dev_uniform, holdout (10,000 each), test (7,128).
set -e
RUN=${RUN:-f22}; MODELS=${MODELS:-"s2_ens:1"}; TB=${TB:-tb_v2}; CSV=${CSV:-submissions/2026-11-29_f22_tbv2.csv}
S="dev dev_uniform holdout test"

plan() { cat <<'EOF'
 0  data          scripts/modal_stage0.sh, modal_stage1.sh   raw data -> integer cache, split (base val 865k playlists,
                  rr_train 100k, dev, dev_uniform, holdout, lock), top-500 neighbourhood candidates, reference run
 1  features      scripts/modal_stage2.sh                    features v1 -> v8 (84 columns per candidate row)
 2  scorers       scripts/aws2_nnp6.sh (nnp1 recipe)         causal transformer "start -> rest"           -> nn/nnp1
                  scripts/aws_ease1.sh                       EASE on 70,000 tracks                        -> nn/ease_l*
                  scripts/aws_px.sh, aws_tk.sh               pair / title-conditional blocks              -> extra/px, tk
                  scripts/aws_tb.sh                          title back-off run for title-only queries    -> runs/tb_v0
                  scripts/s1_fleet0c.sh, s1_fleet1c.sh, s1_tier.sh   18 hybrid transformers, averaged     -> nn/s1_ens8 (.. 18)
                  explore/cknn2.py + dc/cknn_avg.py          contrastive playlist encoders, averaged      -> nn/x_cknn_ens8_*
 3  generation 1  scripts/aws_oof.sh, aws_stack.sh, aws_cknn.sh   first pass v9p out of fold (p1), list-context and
                  feedback blocks (st, prf), second pass v9w ; S2 networks on its top 256: scripts/s2_yc.sh, s2_ycb.sh -> s2_ycA
 4  generation 2  scripts/aws_gen2.sh                        first pass with x_cknn + s1_ens (p1b), blocks, v9h
                  scripts/s2_h.sh, s2_h2.sh                  S2 networks on the top 256 of p1b            -> s2_hA
 5  generation 3  scripts/aws2_gen3.sh, aws2_gen3b.sh        first pass with the 8-model ensembles (p1c)
                  scripts/aws_gen3_m1.sh, aws_gen3_trees.sh  blocks stc / prfc, matrix v9h3, trees        -> m_lgb_v9h3
                  scripts/aws_scv.sh, aws_scv_avg.sh         Mult-VAE score (input of 3 networks)         -> nn/scv
                  scripts/s2_g3.sh, s2_g3b.sh, s2_g3s.sh     S2 networks on the top 256 of p1c            -> s2_g3B
                  scripts/s2_ens6.sh                         rank average g3B x2 + hA + ycA + m_lgb_v9h3  -> preds/s2_ens
 6  title only    scripts/aws_ste.sh                         title -> e5 sentence embedding -> vote       -> nn_title/ste
                  dc/s5_title3.py feats ..., scripts/s5_v3c.sh    learned re-ranker on title candidates   -> runs/tb_v2
 7  final         bash scripts/reproduce_final.sh final      (machine 1)  -> runs/f22
                  bash scripts/reproduce_final.sh csv        (laptop)     -> the CSV, validated
EOF
}

case "${1:-plan}" in
  plan) plan ;;
  final)
    FIN_RUN=$RUN FIN_REF=${REF:-f21} FIN_MODELS="$MODELS" FIN_TB=$TB bash scripts/aws_fin.sh ;;
  csv)
    cd "$(dirname "$0")/../.."
    bash data_challenge/scripts/pull_aws_runs.sh $RUN | tail -n 2
    R="bash data_challenge/run.sh"
    $R uv run python -m dc.make_csv $RUN data_challenge/$CSV
    $R uv run --with pyarrow python data_challenge/validate_submission.py data_challenge/$CSV ;;
esac
