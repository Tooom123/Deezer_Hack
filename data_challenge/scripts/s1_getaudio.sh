# S1: fetch the reduced audio matrix from the hub once it is there (tries until 02:10 UTC)
rm -f ../data/audio_small/*.npy
mkdir -p ../data/audio_small/.dl
while true; do
  rsync -a relay:/vol/out/audio_small/ ../data/audio_small/.dl/ 2>/dev/null
  python -c "import numpy as np; [np.load('../data/audio_small/.dl/'+f) for f in ('audio_tid.npy','audio_pca_a.npy','audio_scale.npy')]" 2>/dev/null && break
  [ $(date -u +%H%M) -gt 0220 ] && [ $(date -u +%H) -lt 12 ] && break
  sleep 90
done
cp ../data/audio_small/.dl/audio_tid.npy ../data/audio_small/.dl/audio_pca_a.npy ../data/audio_small/.dl/audio_scale.npy ../data/audio_small/
ls -la ../data/audio_small/
python -c "import numpy as np; [print(f, np.load('../data/audio_small/'+f, mmap_mode='r').shape, np.load('../data/audio_small/'+f, mmap_mode='r').dtype) for f in ('audio_tid.npy','audio_pca_a.npy','audio_scale.npy')]"
echo "s1_getaudio DONE"
