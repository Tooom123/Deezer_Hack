# S1: push averaged / extra scorers to the hub
rsync -a ../data/nn/s1_e13 relay:/vol/out/aws/nn/ && echo "scores pushed: s1_e13"
echo "s1_push DONE"
