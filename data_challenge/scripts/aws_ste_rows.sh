# Machine 1: the semantic title score on every v8 row of the titled queries (dc/title_emb_rows.py -> nn/ste_row),
# then its bench in the trees: v9h3 + ste_row against m9h3 (same settings, same rows).
# The Mult-VAE bench still running in job gen3t is stopped first: S2 measured that score in its networks (nothing on
# dev, +0.0005 on dev_uniform) and the CPU is needed here.
set -e
for P in $(pgrep -f 'jobs/gen3t\.'); do pkill -P $P || true; kill $P || true; done
pkill -f 'm_lgb_v9h3s' || true
S="dev dev_uniform holdout test"
T="--objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000"
G=$(nvidia-smi --query-gpu=index,memory.used --format=csv,noheader,nounits | sort -t, -k2 -n | head -1 | cut -d, -f1)
HF_HOME=/data/hf HF_HUB_DISABLE_TELEMETRY=1 CUDA_VISIBLE_DEVICES=$G STR_PROCS=10 python -m dc.title_emb_rows rr_train $S 2>&1 | grep --line-buffered -vE 'Warning|warn'
echo "STE ROWS DONE $(date -u +%H:%M:%S)"
export LGB_THREADS=24 DC_PROCS=20 NN_NAMES="nnp1 ease_l3000 ease_l300 x_cknn_ens8_vote x_cknn_ens8_item s1_ens8 ste_row" V9_RAW="px tk stc prfc" V9_DST=v9h3e
python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9h3e --ver v9h3e $T --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run m9h3e m_lgb_v9h3e ref_v0 title_only --sets $S > /dev/null
echo "== m9h3e (v9h3 + semantic title score) vs m9h3"; python -m dc.harness score m9h3e --vs m9h3 | grep -E 'ALL|bootstrap|title|rand'
echo "STE BENCH DONE $(date -u +%H:%M:%S)"
