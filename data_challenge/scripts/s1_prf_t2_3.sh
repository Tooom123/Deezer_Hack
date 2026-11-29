# S1: early partial delivery on the 1,000-candidate tree (machine overloaded): k=10 relevance feedback of the first
# 3 members (f0_6 g1_7 f0_4), averaged, and mixed with s1_ens18 -> s1p10_ens3, s1p10_mix18_3
cd /data/t2/Deezer_Hack/data_challenge
export PYTHONPATH=$PWD
until [ -f ../data/nn/s1p10_s1_f0_4/test.npy ]; do sleep 15; done
sleep 15
python -m dc.s1_avg s1p10_ens3 s1p10_s1_f0_6 s1p10_s1_g1_7 s1p10_s1_f0_4 2>&1 | grep alone
python -m dc.s1_avg s1p10_mix18_3 s1p10_ens3 s1_ens18 2>&1 | grep alone
echo "T2 partial ready: /data/t2/Deezer_Hack/data/nn/s1p10_ens3 s1p10_mix18_3"
echo "s1_prf_t2_3 DONE"
