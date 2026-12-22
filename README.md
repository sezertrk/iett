# İETT güzergâh haritası

https://sezertrk.github.io/iett/

Masaüstü Chrome’da **Canlı dosya takibi** düğmesine basıp programınızın güncellediği iett_eslesme_cikti.json dosyasını seçin. Chrome izni sürerse sayfa yeniden açıldığında takip devam eder. **Takibi durdur** dosya seçimini unutur ve kayıtları korur.

Açık sayfa dosyanın boyutunu ve değişiklik zamanını ayrı bir tarayıcı iş parçacığında yaklaşık 65 ms aralıkla kontrol eder. Okuma sırasında dosya değişirse ilk yeniden deneme 25 ms sonra yapılır. Dosya boyutu ve zamanı aynı kalsa da içerik 2,5 saniyede bir karşılaştırılır. Eksik JSON son geçerli konumları silmez. Filo listesi yoksa tarihli hat gözlemleri kullanılır. Arka plandaki sekmelerde Chrome bu aralığı uzatabilir. Dosya verisi cihazda işlenir. Site İBB veya Cloudflare'a sorgu göndermez. GPS yenileme sıklığını dosyayı yazan program belirler. Beş dakikadan eski GPS noktaları canlı gösterilmez.

İçe aktarma ve canlı takip hem eski araclar dizisini hem 6.1-tekdosya biçimindeki filo_son, hatlar ve eslesme_sozlugu alanlarını destekler. Hat taramasındaki tarihli GPS noktaları ve son filo konumları kendi saatlerine göre işlenir. Aynı araç ve zaman ikinci kez kaydedilmez. Son beş dakikada konum bildirmeyen araçlar canlı sayılmaz.

**Klasörü izle** seçeneği ile iett_eslesme_cikti.json dosyasının bulunduğu klasörü seçin. Tarayıcı klasör için okuma izni ister. Site sadece bu dosya adını açar. Program dosyayı silip aynı adla oluşturduğunda izleme devam eder. Chrome tekrar izin isterse **Takibe devam et** düğmesini kullanın. Dosyadaki aynı GPS gözlemi yeniden sefer oluşturmaz.
