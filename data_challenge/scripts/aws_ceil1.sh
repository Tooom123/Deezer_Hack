# GPU machine (CPU only): what EASE's own candidates add to the real ceiling of the union, at equal list size, on dev.
python -m dc.ceil_union knn_ref:500
python -m dc.ceil_union knn_ref:400 prefix:150
python -m dc.ceil_union knn_ref:400 ease_l3000:150
python -m dc.ceil_union knn_ref:500 ease_l3000:300
python -m dc.ceil_union knn_ref:400 prefix:150 ease_l3000:150
python -m dc.ceil_union knn_ref:1000
python -m dc.ceil_union knn_ref:700 prefix:300 ease_l3000:300
