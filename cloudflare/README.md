# İETT dakika taraması

[Cloudflare Workers Free ile kur](https://deploy.workers.cloudflare.com/?url=https://github.com/sezertrk/iett/tree/main/cloudflare)

Workers Free seçin. D1 için DB bağlantısını koruyun. Ücretli plan veya gizli anahtar gerekmez. Worker adresinde son dakika, yanıt veren hat ve araç sayısı görünür. Cron tetikleyicisinin başlaması 15 dakika sürebilir.

Her dakika 142A, 142, 142B, 146 ve dönüşümlü 41 ana hat sorgulanır. 807 dönüşümlü hat 19 veya 20 dakikada bir taranır. D1 en son 24 saatin herkese açık İBB gözlemlerini tutar. /scans?after= ile Unix dakika değerinden sonraki 15 tur alınır. Özel Google Drive dosyalarına erişim yoktur. Kaynak servis veya ücretsiz CPU sınırı taramayı kesintiye uğratabilir.
