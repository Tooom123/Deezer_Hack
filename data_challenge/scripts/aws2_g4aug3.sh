# Machine 2 (GPUs), 1,000-candidate tree: more augmented networks for the final mix (the families of this tree carry
# the gain of f24). Six new seeds of the g4a family with --cdrop 0.5 (s2_g4d_s812..817) and six more networks of the
# v9h4 family retrained with it (s2_g4k256_s606..611 + C); then the wider means, four sets:
#   s2_g4dA18 (18 networks), s2_g4bC12 (12 networks)
set -e
cp /data/Deezer_Hack/data_challenge/dc/s2_*.py /data/t2/Deezer_Hack/data_challenge/dc/
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=4
S="dev dev_uniform holdout test"
B="--data k256_v9g4_g4a --emb --cross --layers 3 --d 192 --heads 6 --cdrop 0.5"
rec() { case $(($1 % 3)) in 0) R="--epochs 25 --patience 8";; 1) R="--drop 0.2 --epochs 40 --patience 10";; 2) R="--lr 1e-3 --epochs 25 --patience 8";; esac; }
run() { rec $1; python -m dc.s2_train s2_g4d_s$1 --seed $1 $B --predict $S --dev $2 $R | grep --line-buffered -E 'best valid|Error'; }
(run 812 cuda:0; run 813 cuda:0; run 814 cuda:0) &
(run 815 cuda:1; run 816 cuda:1; run 817 cuda:1) &
(python -m dc.s2_reaug cuda:0 0.5 C s2_g4k256_s606 s2_g4k256_s607 s2_g4k256_s608 2>&1 | grep --line-buffered -iE 'best valid|error|Traceback|No module') &
(python -m dc.s2_reaug cuda:1 0.5 C s2_g4k256_s609 s2_g4k256_s610 s2_g4k256_s611 2>&1 | grep --line-buffered -iE 'best valid|error|Traceback|No module') &
wait
python -m dc.s2_avg s2_g4dA18 $(for i in 800 801 802 803 804 805 806 807 808 809 810 811 812 813 814 815 816 817; do echo s2_g4d_s$i; done) --sets $S > /dev/null
python -m dc.s2_avg s2_g4bC12 $(for i in 600 601 602 603 604 605 606 607 608 609 610 611; do echo s2_g4k256_s${i}C; done) --sets $S > /dev/null
echo "G4AUG3 DONE $(date -u +%H:%M:%S)"
