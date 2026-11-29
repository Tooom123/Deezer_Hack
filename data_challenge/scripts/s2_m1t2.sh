# S2 on machine 2: machine-1 s2_ens mapped onto the 1,000-candidate rows, alone and blended with the t2 trees, vs f20
set -e
cp /data/Deezer_Hack/data_challenge/dc/s2_*.py /data/t2/Deezer_Hack/data_challenge/dc/
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD
S="dev dev_uniform"
rsync -a relay:/vol/out/aws/runs/tb_v0 relay:/vol/out/aws/runs/f20 relay:/vol/out/aws/runs/c_u_ens ../data/runs/
mkdir -p ../data/s2/ens_m1; rsync -a relay:/vol/out/aws/s2/ens_m1/ ../data/s2/ens_m1/
python -m dc.s2_map ../data/s2/ens_m1 s2_ens_m1
t() { N=$1; shift; python -m dc.ens r_$N --ver v8 --models "$@" --sets $S > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v0 title_only --sets $S > /dev/null
  echo "== $N = $* vs c_u_ens"; python -m dc.harness score c_$N --vs c_u_ens | grep -E 'ALL|bootstrap'; }
t x_m1 s2_ens_m1:1
t x_m1g4 s2_ens_m1:3 m_lgb_v9g4:1
t x_m1g4b s2_ens_m1:2 m_lgb_v9g4:1
echo "S2M1T2 DONE"
