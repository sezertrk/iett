# İETT dakika taraması

[Cloudflare Workers Free ile kur](https://deploy.workers.cloudflare.com/?url=https://github.com/sezertrk/iett/tree/main/cloudflare)

Workers Free seçin. D1 için DB bağlantısını koruyun. Ücretli plan veya gizli anahtar gerekmez. Worker /status adresinde son dakika, yanıt veren hat ve araç sayısı görünür. Cron tetikleyicisinin başlaması 15 dakika sürebilir.

Her dakika 142A, 142, 142B, 146 ve dönüşümlü 137 ana hat sorgulanır. 807 dönüşümlü hat en geç 6 dakikada taranır. Üç grup için beş cron tetikleyicisi kullanılır. Servis hataları ve eksik turlar bu süreyi uzatabilir. D1 en son 24 saatin herkese açık İBB gözlemlerini tutar. /scans?after= ile Unix dakika değerinden sonraki 15 tur alınır. Özel Google Drive dosyalarına erişim yoktur. Kaynak servis veya ücretsiz CPU sınırı taramayı kesintiye uğratabilir.
