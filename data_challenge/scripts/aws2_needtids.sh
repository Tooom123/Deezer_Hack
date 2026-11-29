# Machine 2 (light): tracks present in the candidate rows / visible tracks of the 1,000-candidate tree (a superset of
# the 500-candidate tree's), sent to the hub so that the laptop reduces and uploads the audio vectors of these only.
cd /data/t2/Deezer_Hack/data_challenge && cp /data/Deezer_Hack/data_challenge/dc/need_tids.py dc/ && PYTHONPATH=$PWD python -m dc.need_tids
ssh relay 'mkdir -p /vol/out/aws'
rsync -a /data/t2/Deezer_Hack/data/need_tids.npy relay:/vol/out/aws/need_tids.npy
echo "NEEDTIDS DONE $(date -u +%H:%M:%S)"
