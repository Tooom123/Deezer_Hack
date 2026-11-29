# Machine 2, 1,000-candidate tree: a seed variant of f24, at the user's request (a candidate of equal expected quality
# built from other networks): the mix of f24 with the second halves of the augmented families (seeds 806-817 of the
# g4a family, 606-611 of the v9h4 family) and the wider tree-1 ensemble. Compared with f24 on dev and dev_uniform.
set -e
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=8
S="dev dev_uniform holdout test"
python -m dc.s2_avg s2_g4dB12 $(for i in 806 807 808 809 810 811 812 813 814 815 816 817; do echo s2_g4d_s$i; done) --sets $S > /dev/null
python -m dc.s2_avg s2_g4bCb $(for i in 606 607 608 609 610 611; do echo s2_g4k256_s${i}C; done) --sets $S > /dev/null
python -m dc.s2_mix mx_v s2_g4dB12:1 s2_g4bCb:1 s2_m1n_c2:2 --sets $S > /dev/null
python -m dc.ens r_mx_v --ver v8 --models mx_v:1 --sets dev dev_uniform > /dev/null
python -m dc.compose_run c_mx_v r_mx_v tb_v2 title_only --sets dev dev_uniform > /dev/null
echo "== mx_v (seed variant of f24) vs f24"; python -m dc.harness score c_mx_v --vs f24 | grep -E 'ALL|bootstrap'
echo "MIXV DONE $(date -u +%H:%M:%S)"
