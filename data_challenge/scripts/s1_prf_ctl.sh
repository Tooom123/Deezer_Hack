# S1 relevance feedback: control (same 6 members without feedback, mixed with s1_ens18) and push of the two scores
rsync -a ../data/nn/s1p5_ens ../data/nn/s1p10_ens relay:/vol/out/aws/nn/ && echo "scores pushed: s1p5_ens s1p10_ens"
python -m dc.s1_avg s1_e6mix18 s1_e6base s1_ens18 2>&1 | grep alone
echo "s1_prf_ctl DONE"
