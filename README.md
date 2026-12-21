# İETT tarayıcı taraması

https://sezertrk.github.io/iett/ açıkken tarayıcı doğrudan İBB GetFiloAracKonum_json servisine istek gönderir. Arka plan sunucusu yoktur. Geçişler tarayıcıda tutulur.

İBB'nin bu siteye CORS izni vermesi gerekir. 21 Aralık 2026 testinde ön kontrol HTTP 500 döndürdü ve Chrome veriye erişemedi. İstek başarısız olursa beş dakika, HTTP 429 durumunda bir saat sonra yeniden denenir. Başarılı sorgular en fazla dakikada birdir.
