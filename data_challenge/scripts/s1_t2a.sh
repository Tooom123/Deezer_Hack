# S1: rescore finished S1 members on the 1,000-candidate tree (/data/t2), from their checkpoints (no training), GPU 0
cp /data/Deezer_Hack/data_challenge/dc/s1_*.py /data/t2/Deezer_Hack/data_challenge/dc/
[ -e /data/t2/Deezer_Hack/data/audio_small ] || ln -s /data/Deezer_Hack/data/audio_small /data/t2/Deezer_Hack/data/audio_small
cd /data/t2/Deezer_Hack/data_challenge
export PYTHONPATH=$PWD CUDA_VISIBLE_DEVICES=0 NN_TITLE=1 NN_HYB=1 NN_LOAD=1
sc() {  # name d layers audio
  [ -f ../data/nn/$1/test.npy ] && return
  NN_NAME=$1 NN_D=$2 NN_LAYERS=$3 NN_AUDIO=$4 python -m dc.s1_prefix 2>&1 | grep --line-buffered -E 'final|Error|Traceback'
}
for m in ${MEMBERS:-s1_r1:256:4:0 s1_r3:384:6:0 s1_r5:256:4:0 s1_r6:256:4:0 s1_f0_1:256:4:0 s1_f0_2:256:4:0 s1_f0_3:256:4:0 s1_g1_1:256:4:0 s1_g1_2:384:6:0 s1_g1_3:256:4:0}; do
  IFS=: read n d l a <<< "$m"
  sc $n $d $l $a
done
echo "s1_t2 DONE"
