# İETT filo haritası

https://sezertrk.github.io/iett/

Eşleştirme yükle ile JSON seçin. Dosyadaki eslesme_sozlugu veya araclar içindeki araç, hat ve güzergâh bilgileri sadece tarayıcıya kaydedilir. Dosyada bulunan eski GPS konumları kullanılmaz. Araç başka hatta geçtiğinde dosyayı yenileyin.

Supabase başarılı yanıtlarda dakikada bir GetFiloAracKonum_json çağırır. İBB bağlantı hatasında en az beş dakika, HTTP 429 durumunda bir saat bekler. Hat başına sorgu yapılmaz. Sunucu son başarılı görüntüyü saklar. Açık ve görünür sayfada eşleşen araçların son beş dakikadaki geçerli GPS noktaları değerlendirilir. Durak geçişleri bu cihazda tutulur. Bilgisayar kapalıyken kaçırılan geçişler hesaplanmaz.
