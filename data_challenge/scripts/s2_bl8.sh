# S2: blend of the 8 nets finished at 01:00
export OUT=s2_ens8 NETS="s2_v2b s2_v2b_s1 s2_v2b_s2 s2_v2b_s3 s2_v3a s2_v3b s2_v3c s2_v4"
bash scripts/s2_blend.sh
