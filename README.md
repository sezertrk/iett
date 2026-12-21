# İETT filo haritası

https://sezertrk.github.io/iett/

Eşleştirme yükle ile JSON seçin. Dosyadaki eslesme_sozlugu veya araclar içindeki araç, hat ve güzergâh bilgileri sadece tarayıcıya kaydedilir. Dosya oluşturulurken güncel olan durak yakınındaki GPS noktaları kendi saatleriyle kaydedilir. Eski konumlar canlı gösterilmez. Araç başka hatta geçtiğinde dosyayı yenileyin.

Supabase başarılı yanıtlarda dakikada bir GetFiloAracKonum_json çağırır. İBB bağlantı hatasında en az beş dakika, HTTP 429 durumunda bir saat bekler. Hat başına sorgu yapılmaz. Sunucu son başarılı görüntüyü saklar. Açık ve görünür sayfada eşleşen araçların son beş dakikadaki geçerli GPS noktaları değerlendirilir. Durak geçişleri bu cihazda tutulur. Bilgisayar kapalıyken kaçırılan geçişler hesaplanmaz.
İstanbul saatine göre 23:59 son tarama dakikasıdır. Mevcut 35 hattın ilk kalkışına göre hafta içi 04:10, hafta sonu 04:20 başlangıç olarak ayarlanmıştır. Yeni yerel dosyalar sunucu saatini değiştirmez.

## Windows
device/IETT.zip paketini çıkartıp IETT.exe ile açın. Cihaz sürümü yalnız toplu filo verisi alır. Dört varsayılan hat için yerel tarama hafta içi 05.30, hafta sonu 05.35 itibarıyla çalışır. Tarayıcıdaki cihaz arşivi ve dosya eşleştirmeleri her site adresi için ayrıdır.

21 Aralık 2026 saat 18.37 eşleştirmeleri site ve Windows paketinde hazır gelir. Siteye gömülü veriler araç kapı numarası ile hat ve güzergâh kodlarını ve 119 durak gözlemini içerir. Sonradan elle seçilen dosyalar tarayıcıda işlenir.
