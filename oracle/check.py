"""Oracle Cloud Shell için salt okunur İETT ön kontrolü. Kaynak oluşturmaz."""
import json, os, subprocess
import urllib.request, urllib.error, xml.etree.ElementTree as ET

def oci(*args):
    try:
        proc = subprocess.run(['oci', *args, '--output','json'], stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE, timeout=30, check=True)
        return json.loads(proc.stdout)['data']
    except (OSError, subprocess.SubprocessError, ValueError, KeyError):
        return None

def check_account():
    tenant = os.getenv('OCI_TENANCY') or os.getenv('OCI_CLI_TENANCY')
    opts = ['--tenancy-id',tenant] if tenant else []
    regions = oci('iam','region-subscription','list',*opts)
    home = next((r['region-name'] for r in regions or [] if r.get('is-home-region')),None)
    print('Ana bölge:', home or 'okunamadı')
    if not home or not tenant:
        print('Kota okunamadı. Oracle Console > Limits, Quotas and Usage ekranına bakın.')
        return
    ads = oci('iam','availability-domain','list','--compartment-id',tenant,'--region',home)
    print('Erişilebilirlik bölgesi sayısı:',len(ads) if ads else 'bilinmiyor')
    for service, name, label in [('compute','standard-a1-core-count','A1 OCPU'),
                                 ('compute','standard-a1-memory-count','A1 RAM (GB)')]:
        args=['limits','resource-availability','get','--service-name',service,'--limit-name',name,
              '--compartment-id',tenant,'--region',home]
        info=oci(*args)
        if info:
            print(label,'kalan kota:',info.get('available'))
        else:
            for i,ad in enumerate(ads or [],1):
                data=oci(*args,'--availability-domain',ad['name'])
                print(label,'AD',i,'kalan kota:',(data or {}).get('available','bilinmiyor'))
    print('Kota bilgisi fiziksel kapasite veya ücretsiz fiyat garantisi vermez.')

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
    for line in ['142','146']:
        check_gps(line)
