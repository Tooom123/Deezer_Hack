# S2: send the reference runs (title fallback tb_v0, finalist f20, current s2 run) to the hub for machine 2
set -e
ssh relay 'mkdir -p /vol/out/aws/runs'
rsync -a ../data/runs/tb_v0 ../data/runs/tb_v2 ../data/runs/f20 ../data/runs/f22 ../data/runs/c_u_ens relay:/vol/out/aws/runs/
ssh relay 'ls /vol/out/aws/runs/'
echo "PUSH DONE"
