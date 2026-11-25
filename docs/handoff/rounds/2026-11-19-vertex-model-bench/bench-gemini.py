import json, glob, random, subprocess, sys, time, urllib.request, urllib.error, concurrent.futures as cf, os
REPO = sys.argv[1]
random.seed(7)
by = {}
for f in sorted(glob.glob(f'{REPO}/packages/content/questions/*/*.json')):
    for q in json.load(open(f)):
        if 'options' in q and q.get('answer'):
            by.setdefault(q['id'].rsplit('-', 2)[0], []).append(q)
STIM = {}
for f in glob.glob(f'{REPO}/packages/content/questions/*/stimuli.json'):
    d = json.load(open(f))
    for st in (d if isinstance(d, list) else d.get('stimuli', [])): STIM[st['id']] = st
items = []
for c, qs in sorted(by.items()):
    items += random.sample(qs, 15)
PRICE = {  # $ per 1M tokens (in, out) -- third-party listings, unverified
 'gemini-3.8-flash': (0.75, 3.75), 'gemini-3.5-flash': (1.50, 9.0), 'gemini-3.1-pro-preview': (2.0, 12.0),
 'gemini-3.5-flash-lite': (0.30, 2.50), 'gemini-3.1-flash-lite': (0.25, 1.50),
 'gemini-3.7-flash': (None, None), 'gemini-3.6-flash': (None, None)}
tok = subprocess.run(['gcloud','auth','application-default','print-access-token'],capture_output=True,text=True).stdout.strip().splitlines()[-1]
def prompt(q):
    opts = '\n'.join(f"{o['key']}. {o['text']}" for o in q['options'])
    stim = STIM.get(q.get('stimulusId')) if q.get('stimulusId') else None
    head = (f"{stim['title']}\n{stim['body']}\n\n") if stim else ''
    return ("Solve this AP-style multiple-choice question independently. Work it out, then answer.\n\n"
            f"{head}{q['stem']}\n\n{opts}\n\nReply with only JSON: {{\"answer\":\"A|B|C|D\"}}")
def call(model, q):
    url = f'https://aiplatform.googleapis.com/v1/projects/claude-code-507316/locations/global/publishers/google/models/{model}:generateContent'
    body = {'contents':[{'role':'user','parts':[{'text':prompt(q)}]}],
            'generationConfig':{'maxOutputTokens':16384,'temperature':0,'responseMimeType':'application/json'}}
    for attempt in range(4):
        try:
            r = urllib.request.Request(url, json.dumps(body).encode(), {'Authorization':f'Bearer {tok}','Content-Type':'application/json'})
            d = json.load(urllib.request.urlopen(r, timeout=180))
            u = d.get('usageMetadata', {})
            txt = d['candidates'][0]['content']['parts'][-1].get('text','')
            try: ans = json.loads(txt)['answer'].strip().upper()[:1]
            except Exception: ans = None
            return dict(model=model, id=q['id'], key=q['answer'], ans=ans, pin=u.get('promptTokenCount',0),
                        out=u.get('candidatesTokenCount',0), think=u.get('thoughtsTokenCount',0))
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 503): time.sleep(5*(attempt+1)); continue
            return dict(model=model, id=q['id'], key=q['answer'], ans=None, err=e.code, pin=0, out=0, think=0)
        except Exception as e:
            time.sleep(3)
    return dict(model=model, id=q['id'], key=q['answer'], ans=None, err='fail', pin=0, out=0, think=0)
models = list(PRICE)
jobs = [(m, q) for m in models for q in items]
res = []
with cf.ThreadPoolExecutor(8) as ex:
    for r in ex.map(lambda a: call(*a), jobs): res.append(r)
json.dump(res, open('/tmp/ayc-bench/results_v2.json','w'))
print(f'{"model":26} n  agree  err  in/item out+think/item  $/item  $/1k items')
for m in models:
    rs = [r for r in res if r['model']==m]; n=len(rs)
    ok = sum(r['ans']==r['key'] for r in rs); err = sum(r['ans'] is None for r in rs)
    pin = sum(r['pin'] for r in rs)/n; out = sum(r['out']+r['think'] for r in rs)/n
    p = PRICE[m]; cost = None if p[0] is None else (pin*p[0]+out*p[1])/1e6
    print(f'{m:26} {n} {ok/n:6.1%} {err:3d} {pin:8.0f} {out:12.0f}  ' + (f'{cost:.5f}  {cost*1000:7.2f}' if cost else 'n/a'))
