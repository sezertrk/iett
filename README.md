# İETT cihaz taraması

[Windows paketini](device/IETT.zip) çıkarıp IETT.exe çalıştırın. [Site](https://sezertrk.github.io/iett/) açıkken tarayıcı yerel uygulamaya 15 saniyede bir bağlanır. Uygulama tüm sekmeler için dakikada en çok bir GetFiloAracKonum_json sorgusu yapar. Hata durumunda beş dakika, HTTP 429 sonrası bir saat bekler. Türkiye saatine göre hafta içi 05.30, hafta sonu 05.35 ile 23.59 arasında çalışır. Arka planda tarayıcı zamanlayıcıları yavaşlayabilir.

Bulut taramaları kapalıdır. Kayıtlar tarayıcıda saklanır. Güncel hat atamaları için eşleştirme JSON dosyasını yenileyin. 21 Aralık 2026 tarihli gözlemler ayrı bir düğmeden açılır.
