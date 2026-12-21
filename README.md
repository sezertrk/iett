# İETT tarayıcı taraması

https://sezertrk.github.io/iett/ açıkken Chrome, Cloudflare Worker üzerindeki /fleet adresine istek gönderir. Worker yalnızca İBB GetFiloAracKonum_json çağrısını yapar. Zamanlanmış görev yoktur. Cloudflare son filo yanıtını ve deneme durumunu tutar. Sefer kayıtları ve yüklenen eşleştirmeler tarayıcıda işlenir.

İstanbul saatine göre hafta içi 05.30, hafta sonu 05.35 ile 23.59 arasında istek yapılabilir. Filo sorguları en az 60 saniye aralıklıdır. HTTP 429 için bir saat, diğer hatalar için beş dakika beklenir. Bağlantı noktasına bağlı olarak İBB erişimi zaman aşımına uğrayabilir. Durum satırındaki üç harfli kod isteği karşılayan Cloudflare noktasını gösterir.
