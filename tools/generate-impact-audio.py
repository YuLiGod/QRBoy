from pathlib import Path
import math, wave, struct, random

# Original synthesized metallic impacts. No external audio licensing dependency.
out=Path('assets/resources/audio');out.mkdir(parents=True,exist_ok=True)
for name,duration,freqs in [('clash',.14,[1750,2935,4610]),('break',.25,[1150,2010,3375,5240])]:
 rng=random.Random(44);data=[];rate=22050
 for i in range(int(rate*duration)):
  t=i/rate;attack=min(1,t/.0015);env=math.exp(-t/(.032 if name=='clash' else .055))
  v=sum(math.sin(2*math.pi*f*t)*math.exp(-t*(j+1)*8)/(j+2) for j,f in enumerate(freqs))
  v=(v*.55+(rng.random()*2-1)*.17*math.exp(-t*70))*env*attack
  data.append(struct.pack('<h',int(max(-1,min(1,v)) * 24000)))
 with wave.open(str(out/(name+'.wav')),'wb') as w:
  w.setnchannels(1);w.setsampwidth(2);w.setframerate(rate);w.writeframes(b''.join(data))
