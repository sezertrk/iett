# İstanbul otobüs haritası
GitHub Pages için main dalının kök dizinini seçin. Harita ve canlı veriler internet bağlantısı gerektirir. Seçili hatlar sayfa açıkken yaklaşık 10 saniyede bir sorgulanır. Seferler yalnızca bu tarayıcıda 7 gün saklanır. Ortak güzergâhlarda deparı belirlenemeyen araçlar haritada görünür ancak sefer kaydı oluşturmaz.

GitHub Actions her 5 dakikada bir tarama isteği planlar. Çalışma saatleri garanti edilmez. 142A, 142, 142B ve 146 ile sıradaki 24 hat sorgulanır. archive dalındaki record.json herkese açıktır. Son 7 günün en yeni 7000 sefer kaydı görünür. Tarayıcı kayıtları yüklenmez. GitHub 60 gün etkinlik olmayan açık depolarda zamanlayıcıyı devre dışı bırakabilir. Actions bölümünden Sefer arşivi işini yeniden etkinleştirebilirsiniz.
