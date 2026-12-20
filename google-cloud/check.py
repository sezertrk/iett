"""Salt okunur Google Cloud Shell ve İBB bağlantı kontrolü."""
import json, subprocess, urllib.request, urllib.error, xml.etree.ElementTree as ET
from datetime import datetime, timezone, timedelta

def gcloud(*args):
    try:
        cmd=['gcloud',*args,'--quiet','--format=json']
        return json.loads(subprocess.check_output(cmd,timeout=25,stderr=subprocess.DEVNULL))
    except (OSError,ValueError,subprocess.SubprocessError):
        return None

def check_account():
    p=(gcloud('config','list') or {}).get('core',{}).get('project')
    print('Proje seçili' if p else 'Proje seçilmemiş veya gcloud kullanılamıyor')
    if not p:
        return
    billing=gcloud('billing','projects','describe',p)
    print('Faturalandırma:',('bağlı' if billing.get('billingEnabled') else 'bağlı değil') if billing else 'okunamadı')
    services=gcloud('services','list','--enabled','--project',p)
    if services is not None:
        names={x.get('config',{}).get('name') for x in services}
        for name in ['run','cloudscheduler','cloudbuild','artifactregistry']:
            print(name,'etkin' if name+'.googleapis.com' in names else 'etkin değil')
    else:
        print('API durumu okunamadı')
def check_gps(code):
    method='GetHatOtoKonum_json'
    body=('<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>'
          '<GetHatOtoKonum_json xmlns="http://tempuri.org/"><HatKodu>'+code+
          '</HatKodu></GetHatOtoKonum_json></soap:Body></soap:Envelope>')
    req=urllib.request.Request('https://api.ibb.gov.tr/iett/FiloDurum/SeferGerceklesme.asmx',
        data=body.encode(),headers={'Content-Type':'text/xml; charset=utf-8',
        'SOAPAction':'"http://tempuri.org/'+method+'"'})
    try:
        with urllib.request.urlopen(req,timeout=12) as response:
            root=ET.fromstring(response.read(3000000))
        raw=next(e.text for e in root.iter() if e.tag.endswith(method+'Result'))
        rows=json.loads(raw)
        stamps=[str(r['son_konum_zamani']) for r in rows if r.get('son_konum_zamani')
                and str(r.get('guzergahkodu','')).startswith(code+'_')]
        print(code,'İBB konum kaydı:',len(stamps),'örnek saat:',stamps[0][:25] if stamps else '-')
    except urllib.error.HTTPError as e:
        print(code,'İBB HTTP',e.code)
    except (OSError,ValueError,ET.ParseError,StopIteration,TypeError,AttributeError) as e:
        print(code,'İBB yanıtı alınamadı:',type(e).__name__)

if __name__=='__main__':
    check_account()
    print('Türkiye saati:',datetime.now(timezone(timedelta(hours=3))).strftime('%F %T'))
    for line in ['142','146']:
        check_gps(line)
