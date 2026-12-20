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

Öncelik 142, 142A, 142ES, 144A, 146, 147 ile seçilen hatlardadır.
811 ana hat sırayla sorgulanır. Depar eşleştirmesi İBB güzergâh kodunu kullanır.
İBB sınır bildirirse program bekler. Sonraki deneme zamanını İstatistikler'de görebilirsiniz.
Her durak geçişi garanti edilemez.

## Kaynaktan derleme (Go 1.27, Bash, depo kökünde)

    cp index.html cloudflare/lines.json desktop/
    GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o IETT.exe desktop/main.go
