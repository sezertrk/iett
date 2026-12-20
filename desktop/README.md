# İETT Yerel • Windows 10/11 x64

IETT-Windows.zip dosyasını bir klasöre çıkarın ve IETT.exe uygulamasını açın.
Harita kendiliğinden açılmazsa tarayıcıdan http://127.0.0.1:17842/ adresine gidin.
Başka bir bilgisayardan erişim yoktur. Yönetici izni ve kurulum gerekmez.

Program açık ve bilgisayar uyanık olduğu sürece internet üzerinden İBB'yi sorgular.
Harita sekmesini kapatabilirsiniz. Programın siyah penceresini kapatmak taramayı durdurur.
Bildirim alanında veya Windows başlangıcında otomatik çalışmaz.

Ham konumlar %APPDATA%\IETT-Yerel\GPS klasöründe tarihli JSONL dosyalarına yazılır.
Program eski dosyaları silmez. Kullanmadığınız günleri program kapalıyken taşıyabilirsiniz.
Sefer kayıtları paneli son 30 dakikayı işler. CSV için paneldeki indirme düğmesini kullanın.
Tarayıcı geçmişi aynı bilgisayar ve tarayıcı profilindeki yerel harita kayıtlarıdır.
Buluta kayıt gönderilmez. Harita karoları internetten alınır. Tarifeler dosyaya gömülüdür.

Yalnız 142, 142A, 144A, 146 ve 147 taranır. Harita seçimi ek istek başlatmaz.
Her 36 saniyede bir sıradaki hat sorgulanır. Hat başına hedef saatte 20 istektir.
İlk geçişte eski programı kapatın. Eski program son bir saat içinde çalıştıysa
son isteğinden itibaren 60 dakika bekleyin. Sonraki açılışlarda bu sürüm kendi
sayacını ve sırasını saatlik-kota.json dosyasından yükler. Başka uygulamaların
kullandığı hakları göremez. Hatalı denemeler de sayılır. İBB sınır bildirirse
program bir saat bekler. 3 dakikalık aralıkta bazı durak geçişleri kaçabilir.

## Kaynaktan derleme (Go 1.27, Bash, depo kökünde)

    cp index.html desktop/
    GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o IETT.exe desktop/main.go
