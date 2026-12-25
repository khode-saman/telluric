import json, time, urllib.request
from playwright.sync_api import sync_playwright
def rpc(m,p):
    r=urllib.request.Request("https://mainnet.base.org",json.dumps(dict(jsonrpc="2.0",id=1,method=m,params=p)).encode(),{"content-type":"application/json","user-agent":"Mozilla/5.0"})
    return json.load(urllib.request.urlopen(r,timeout=20))["result"]
def busy():
    for _ in range(6):
        for a in {t["from"] for t in rpc("eth_getBlockByNumber",["latest",True])["transactions"]}:
            time.sleep(.15)
            try:
                n=int(rpc("eth_getTransactionCount",[a,"latest"]),16)
                if 800<n<3500 and rpc("eth_getCode",[a,"latest"])=="0x": return a
            except Exception: pass
JS="""(()=>{const a='%s';const p={isMetaMask:true,on(){},removeListener(){},request:async({method,params})=>{
 if(method==='eth_requestAccounts'||method==='eth_accounts')return [a];
 if(method==='eth_chainId')return '0x2105'; if(method==='net_version')return '8453';
 if(method.startsWith('wallet_'))return null;
 const r=await fetch('https://mainnet.base.org',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}).then(r=>r.json());return r.result}};
 window.ethereum=p;const d=()=>window.dispatchEvent(new CustomEvent('eip6963:announceProvider',{detail:Object.freeze({info:{uuid:'1',name:'Test',icon:'data:,',rdns:'t.t'},provider:p})}));
 window.addEventListener('eip6963:requestProvider',d);d();})()"""
out=[]
with sync_playwright() as pw:
    b=pw.chromium.launch()
    for name,a in (("own","0xd35aEdC0bDd9A68D24D44B1b4237E54F43Efe07f"),("busy",busy())):
        if not a: out.append(name+": no address"); continue
        pg=b.new_page(viewport={"width":1280,"height":900}); pg.add_init_script(JS%a)
        bad={}
        pg.on("requestfailed",lambda r:bad.__setitem__(r.url.split("?")[0],r.failure))
        pg.on("response",lambda r:r.status>=400 and bad.__setitem__(r.url.split("?")[0],r.status))
        pg.on("pageerror",lambda e:out.append("PAGEERROR "+str(e)))
        pg.goto("https://telluric-seven.vercel.app/wallet"); t=time.time(); pg.click("#connect"); pg.wait_for_timeout(1500)
        if pg.locator("#wallets button:visible").count(): pg.locator("#wallets button:visible").first.click()
        try: pg.wait_for_function("!document.querySelector('#result').hidden && document.querySelector('#reading').hidden",timeout=240000)
        except Exception as e: out.append("TIMEOUT "+pg.locator("#progress").inner_text())
        out.append(f"== {name} {time.time()-t:.1f}s failures={bad}")
        pg.wait_for_timeout(4200); pg.locator("#ranks").scroll_into_view_if_needed(); pg.wait_for_timeout(3200)
        out.append(pg.locator("main").inner_text()[:2600])
        if pg.locator("#x").is_visible():
            from urllib.parse import urlparse,parse_qs
            import re
            q=parse_qs(urlparse(pg.get_attribute("#x","href")).query); out.append("TWEET "+q["text"][0]+" | "+q["url"][0])
            h=urllib.request.urlopen(urllib.request.Request(q["url"][0],headers={"user-agent":"Twitterbot/1.0"})).read().decode()
            out+=[m for m in re.findall(r'<meta [^>]*>',h) if "twitter" in m or "og:image" in m]
            t=time.time(); g=urllib.request.urlopen(urllib.request.Request(re.search(r'twitter:image" content="([^"]+)',h)[1],headers={"user-agent":"Twitterbot/1.0"})); d=g.read(); out.append(f"IMAGE {g.status} {g.headers['content-type']} {len(d)} {time.time()-t:.2f}s"); open(f"check/{name}_card.png","wb").write(d)
        pg.screenshot(path=f"check/{name}.png",full_page=True)
open("check/out.txt","w").write("\n".join(out))
