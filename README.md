# İstanbul otobüs haritası
GitHub Pages için main dalının kök dizinini seçin. Harita ve canlı veriler internet bağlantısı gerektirir. Seçili hatlar sayfa açıkken yaklaşık 10 saniyede bir sorgulanır. Cihaz kayıtları bu tarayıcıda 7 gün saklanır. Ortak güzergâhlarda deparı belirlenemeyen araçlar haritada görünür ancak sefer kaydı oluşturmaz.

Arşiv için sync.sh, Node 24 ve GitHub yazma erişimi gerekir. Çalışma saatleri garanti edilmez. Her turda 142A, 142, 142B ve 146 öncelikli olmak üzere 811 hat hedeflenir. Beş paralel görev birer saniye aralıklarla sorgu gönderir. İBB hız sınırı veya sekiz dakika sonunda yeni sorgular durur. Sonraki tur kaldığı yerden devam eder. archive dalındaki record.json herkese açıktır. Son 7 günün en yeni 7000 sefer kaydı görünür. Tarayıcı kayıtları yüklenmez.
