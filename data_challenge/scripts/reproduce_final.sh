#!/usr/bin/env bash
# Reproduce the retained CSV (run f23 -> submissions/2026-11-29_f23_gen4a.csv).
#
#   bash scripts/reproduce_final.sh            print the ordered list of steps (what ran, where, how long)
#   bash scripts/reproduce_final.sh final      machine 2: rebuild run f23 from the stored per-row predictions of the
#                                              1,000-candidate tree (ensemble + title-only run), score it on dev
#   bash scripts/reproduce_final.sh csv        laptop: write and validate the CSV from run f23 (data/runs/f23)
#
# The full chain needs the two GPU machines (48 vCPU, 2 x 96 GB GPU each) and about 14 hours; every step below is a
# committed script, launched with tools/gjob.sh (cwd data_challenge/, venv python, DC_PROCS=40, LGB_THREADS=44).
# Sets: rr_train (100,000 re-ranker queries), dev, dev_uniform, holdout (10,000 each), test (7,128).
# Tree 1 = top 500 candidates per query (machine 1); tree 2 = top 1,000 candidates (machine 2, /data/t2).
set -e
RUN=${RUN:-f23}; MODELS=${MODELS:-"s2_ens_t2:1"}; TB=${TB:-tb_v2}; CSV=${CSV:-submissions/2026-11-29_f23_gen4a.csv}

plan() { cat <<'EOF'
 0  data          scripts/modal_stage0.sh, modal_stage1.sh   raw data -> integer cache, split (base val 865k playlists,
                  rr_train 100k, dev, dev_uniform, holdout, lock), top-500 neighbourhood candidates, reference run
 1  features      scripts/modal_stage2.sh                    features v1 -> v8 (84 columns per candidate row)
 2  scorers       scripts/aws2_nnp6.sh (nnp1 recipe)         causal transformer "start -> rest"           -> nn/nnp1
                  scripts/aws_ease1.sh                       EASE on 70,000 tracks                        -> nn/ease_l*
                  scripts/aws_px.sh, aws_tk.sh               pair / title-conditional blocks              -> extra/px, tk
                  scripts/aws_tb.sh                          title back-off run for title-only queries    -> runs/tb_v0
                  scripts/s1_fleet0c.sh, s1_fleet1c.sh, s1_tier.sh   18 hybrid transformers, averaged     -> nn/s1_ens8 .. s1_ens18
                  explore/cknn2.py + dc/cknn_avg.py          contrastive playlist encoders, averaged      -> nn/x_cknn_ens8_*, ens12_*
 3  generation 1  scripts/aws_oof.sh, aws_stack.sh, aws_cknn.sh   first pass v9p out of fold (p1), list-context and
                  feedback blocks (st, prf), second pass v9w ; S2 networks on its top 256: scripts/s2_yc.sh, s2_ycb.sh -> s2_ycA
 4  generation 2  scripts/aws_gen2.sh                        first pass with x_cknn + s1_ens (p1b), blocks, v9h
                  scripts/s2_h.sh, s2_h2.sh                  S2 networks on the top 256 of p1b            -> s2_hA
 5  generation 3  scripts/aws2_gen3.sh, aws2_gen3b.sh        first pass with the 8-model ensembles (p1c)
                  scripts/aws_gen3_m1.sh, aws_gen3_trees.sh  blocks stc / prfc, matrix v9h3, trees        -> m_lgb_v9h3
                  scripts/aws_scv.sh, aws_scv_avg.sh         Mult-VAE score (input of 3 networks)         -> nn/scv
                  scripts/s2_g3.sh, s2_g3b.sh, s2_g3s.sh     S2 networks on the top 256 of p1c            -> s2_g3B
                  scripts/s2_ens6.sh                         rank average g3B x2 + hA + ycA + m_lgb_v9h3  -> preds/s2_ens
 6  generation 4  scripts/aws2_k1000.sh, aws2_cknn8_t2.sh, s1_t2fin.sh   tree 2: features and scorers on 1,000 candidates
    (tree 2)      scripts/aws2_gen4.sh, aws2_gen4c.sh        first pass v9g4, out of fold (p1d)
                  scripts/s2_g4a.sh                          S2 networks on the top 256 of p1d            -> s2_g4aA
                  scripts/s2_ens7.sh                         s2_ens of tree 1 reported on tree-2 rows (dc/s2_map.py),
                                                             rank-position mix g4aA x1 + s2_ens x2 (dc/s2_mix.py) -> preds/s2_ens_t2
 7  title only    scripts/aws_ste.sh                         title -> e5 sentence embedding -> vote       -> nn_title/ste
                  dc/s5_title3.py feats ..., scripts/s5_v3c.sh    learned re-ranker on title candidates   -> runs/tb_v2
 8  final         bash scripts/reproduce_final.sh final      (machine 2)  -> runs/f23, sent to the hub
                  bash scripts/reproduce_final.sh csv        (laptop)     -> the CSV, validated
EOF
}

case "${1:-plan}" in
  plan) plan ;;
  final)
    FIN_RUN=$RUN FIN_REF=${REF:-f22} FIN_MODELS="$MODELS" FIN_TB=$TB bash "$(dirname "$0")/aws2_fin.sh" ;;
  csv)
    cd "$(dirname "$0")/../.."
    bash data_challenge/scripts/pull_aws_runs.sh $RUN | tail -n 2
    R="bash data_challenge/run.sh"
    $R uv run python -m dc.make_csv $RUN data_challenge/$CSV
    $R uv run --with pyarrow python data_challenge/validate_submission.py data_challenge/$CSV ;;
esac
