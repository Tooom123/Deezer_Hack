# Machine 1 (CPU): word-level title back-off (dc/title_tok.py, block tk) for every set. Only the block is computed here
# (22 processes, beside the out-of-fold job); its test in LightGBM comes with the next feature set.
DC_PROCS=22 python -m dc.title_tok dev rr_train dev_uniform holdout test
echo "TK DONE $(date -u +%H:%M:%S)"
