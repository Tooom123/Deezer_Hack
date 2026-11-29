# S5: score alone of nn/s5_t1 on title+1, then the objective test (xendcg, binary) on v3 features
python -m dc.s5_t1eval
bash scripts/s5_obj.sh
echo "S5FIN DONE"
