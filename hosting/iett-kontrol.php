<?php
// Tek seferlik test. Sonucu aldıktan sonra bu dosyayı silin.
header('Content-Type: text/plain; charset=utf-8');
header('Cache-Control: no-store');
ini_set('display_errors','0');
date_default_timezone_set('Europe/Istanbul');
echo "İETT bağlantı testi · ".date('d.m.Y H:i:s')."\n";
if (!function_exists('curl_init')) exit("PHP cURL kapalı.\n");
$lock = @fopen(sys_get_temp_dir().'/iett-'.hash('sha256',__FILE__).'.lock','c+');
if (!$lock || !flock($lock, LOCK_EX|LOCK_NB)) exit("Test kilidi açılamadı.\n");
if (time()-(int)stream_get_contents($lock)<60) exit("Tekrar denemek için bir dakika bekleyin.\n");
rewind($lock);
fwrite($lock,(string)time());
fflush($lock);
foreach (array('142','146') as $code) {
    $body='<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><GetHatOtoKonum_json xmlns="http://tempuri.org/"><HatKodu>'.$code.'</HatKodu></GetHatOtoKonum_json></soap:Body></soap:Envelope>';
    $ch=curl_init('https://api.ibb.gov.tr/iett/FiloDurum/SeferGerceklesme.asmx');
    curl_setopt_array($ch,array(CURLOPT_POSTFIELDS=>$body,CURLOPT_RETURNTRANSFER=>true,CURLOPT_CONNECTTIMEOUT=>5,CURLOPT_TIMEOUT=>10,
        CURLOPT_HTTPHEADER=>array('Content-Type: text/xml; charset=utf-8','SOAPAction: "http://tempuri.org/GetHatOtoKonum_json"')));
    $xml=curl_exec($ch);
    $status=curl_getinfo($ch,CURLINFO_HTTP_CODE);
    echo "$code · HTTP $status · ";
    if ($xml===false) {echo "cURL hata kodu ".curl_errno($ch)."\n";continue;}
    if ($status!=200 || !preg_match('~<GetHatOtoKonum_jsonResult[^>]*>(.*?)</GetHatOtoKonum_jsonResult>~s',$xml,$m)) {echo "İBB yanıtı okunamadı\n";continue;}
    $rows=json_decode(html_entity_decode($m[1],ENT_QUOTES|ENT_XML1,'UTF-8'),true);
    if (!is_array($rows)) {echo "Geçersiz veri\n";continue;}
    $fresh=0;
    foreach ($rows as $r) {
        if (!isset($r['son_konum_zamani'],$r['guzergahkodu']) || strpos($r['guzergahkodu'],$code.'_')!==0) continue;
        $age=time()-strtotime($r['son_konum_zamani']);
        if ($age>=-30 && $age<=300) $fresh++;
    }
    echo count($rows)." kayıt · $fresh güncel GPS\n";
}
echo "Test bitti. Kontrol dosyasını silebilirsiniz.\n";
