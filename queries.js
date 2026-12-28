// =========================================================================
// TÜM SQL SORGULARI (ev_charging_kds Veritabanı - Merkezi Sorgu Dosyası)
// server.js tüm veritabanı işlemlerini bu dosyadaki sorgularla çalıştırır.
// =========================================================================

module.exports = {
    // ---------------------------------------------------------------------
    // 1. İLLER VE İSTASYONLAR
    // ---------------------------------------------------------------------

    // 81 ilin toplam EV, AC/DC soket ve istasyon sayılarını getirir
    GET_ILLER: `
        SELECT i.*,
               COALESCE(SUM(ist.ac_soket_sayisi), 0) AS toplam_ac,
               COALESCE(SUM(ist.dc_soket_sayisi), 0) AS toplam_dc,
               COUNT(ist.istasyon_id) AS istasyon_sayisi
        FROM iller i
        LEFT JOIN istasyonlar ist ON i.il_id = ist.il_id
        GROUP BY i.il_id
    `,

    // 149 istasyonu il, bölge, operatör gücü (kW) ve ortalama günlük performans verileriyle getirir
    GET_ISTASYONLAR: `
        SELECT ist.*,
               i.il_adi,
               COALESCE(b.bolge_adi, i.bolge, 'Diğer') AS bolge,
               COALESCE(op.maks_guc_kw, 180) AS maks_guc_kw,
               p.ort_gunluk_kwh,
               p.ort_gunluk_sarj
        FROM istasyonlar ist
        JOIN iller i ON ist.il_id = i.il_id
        LEFT JOIN bolgeler b ON i.bolge_id = b.bolge_id
        LEFT JOIN operatorler op ON ist.operator_id = op.operator_id
        LEFT JOIN (
            SELECT istasyon_id,
                   ROUND(AVG(gunluk_kwh_tuketim)) AS ort_gunluk_kwh,
                   ROUND(AVG(gunluk_sarj_sayisi)) AS ort_gunluk_sarj
            FROM istasyon_performans
            GROUP BY istasyon_id
        ) p ON ist.istasyon_id = p.istasyon_id
    `,

    // ---------------------------------------------------------------------
    // 2. KDS KARAR MOTORU, PARAMETRELER VE 3 YILLIK TREND
    // ---------------------------------------------------------------------

    // Aktif KDS parametrelerinin kod ve varsayılan değerlerini getirir
    GET_KDS_PARAM_VALUES: `
        SELECT kod, varsayilan_deger
        FROM kds_parametreleri
        WHERE aktif = 1
    `,

    // Aktif tüm KDS parametrelerini detaylarıyla getirir
    GET_KDS_PARAMETRELER: `
        SELECT *
        FROM kds_parametreleri
        WHERE aktif = 1
        ORDER BY parametre_id ASC
    `,

    // KDS EV artış oranı parametresini getirir
    GET_EV_ARTIS_ORANI: `
        SELECT varsayilan_deger
        FROM kds_parametreleri
        WHERE kod = 'EV_ARTIS_ORANI' AND aktif = 1
    `,

    // İl bazlı KDS analizi için EV, DC soket, istasyon sayısı ve trafo durumunu getirir
    GET_KDS_IL_ANALIZ: `
        SELECT i.il_id,
               i.il_adi,
               COALESCE(b.bolge_adi, i.bolge, 'Diğer') AS bolge,
               i.lat,
               i.lng,
               i.toplam_ev_sayisi,
               COALESCE(SUM(ist.dc_soket_sayisi), 0) AS mevcut_dc_soket,
               COUNT(ist.istasyon_id) AS istasyon_sayisi,
               t.uygunluk_durumu AS trafo_durumu
        FROM iller i
        LEFT JOIN bolgeler b ON i.bolge_id = b.bolge_id
        LEFT JOIN istasyonlar ist ON i.il_id = ist.il_id
        LEFT JOIN sebeke_trafo_durumu t ON i.il_id = t.il_id
        GROUP BY i.il_id, i.il_adi, bolge, i.lat, i.lng, i.toplam_ev_sayisi, t.uygunluk_durumu
    `,

    // Tüm Türkiye için 2024–2026 aylık EV talep serisini getirir
    GET_YILLIK_TREND_ALL: `
        SELECT g.yil, g.donem_ay, SUM(g.kayitli_ev_sayisi) AS toplam_talep
        FROM ev_talep_gecmisi g
        JOIN iller i ON g.il_id = i.il_id
        LEFT JOIN bolgeler b ON i.bolge_id = b.bolge_id
        GROUP BY g.yil, g.donem_ay
        ORDER BY g.yil ASC, g.donem_ay ASC
    `,

    // Seçilen bölge için 2024–2026 aylık EV talep serisini getirir
    GET_YILLIK_TREND_BY_BOLGE: `
        SELECT g.yil, g.donem_ay, SUM(g.kayitli_ev_sayisi) AS toplam_talep
        FROM ev_talep_gecmisi g
        JOIN iller i ON g.il_id = i.il_id
        LEFT JOIN bolgeler b ON i.bolge_id = b.bolge_id
        WHERE COALESCE(b.bolge_adi, i.bolge) = ?
        GROUP BY g.yil, g.donem_ay
        ORDER BY g.yil ASC, g.donem_ay ASC
    `,

    // ---------------------------------------------------------------------
    // 3. KULLANICI YÖNETİMİ VE KİMLİK DOĞRULAMA (AUTH & RBAC)
    // ---------------------------------------------------------------------

    // Kullanıcı adı ve şifre ile giriş doğrulaması yapar
    AUTH_LOGIN: `
        SELECT k.kullanici_id, k.kullanici_adi, k.ad_soyad, k.rol, k.il_id,
               COALESCE(i.il_adi, 'Tüm Türkiye') AS il_adi,
               COALESCE(i.bolge, 'Genel') AS bolge
        FROM kullanicilar k
        LEFT JOIN iller i ON k.il_id = i.il_id
        WHERE k.kullanici_adi = ? AND k.sifre = ?
    `,

    // Kullanıcının son giriş zamanını günceller
    UPDATE_LAST_LOGIN: `
        UPDATE kullanicilar
        SET son_giris_zamani = NOW()
        WHERE kullanici_id = ?
    `,

    // Sistem işlem loguna yeni kayıt ekler
    INSERT_SISTEM_LOG: `
        INSERT INTO sistem_islem_loglari (kullanici_id, islem_turu, detay)
        VALUES (?, ?, ?)
    `,

    // Kullanıcı adının daha önce alınıp alınmadığını kontrol eder
    CHECK_USERNAME_EXISTS: `
        SELECT kullanici_id
        FROM kullanicilar
        WHERE kullanici_adi = ?
    `,

    // Yeni Analist kullanıcısı ekler
    INSERT_USER: `
        INSERT INTO kullanicilar (kullanici_adi, sifre, ad_soyad, rol, il_id)
        VALUES (?, ?, ?, 'Analist', ?)
    `,

    // ID'ye göre tek kullanıcı detayını getirir
    GET_USER_BY_ID: `
        SELECT k.kullanici_id, k.kullanici_adi, k.ad_soyad, k.rol, k.il_id,
               COALESCE(i.il_adi, 'Belirtilmedi') AS il_adi,
               COALESCE(i.bolge, 'Genel') AS bolge
        FROM kullanicilar k
        LEFT JOIN iller i ON k.il_id = i.il_id
        WHERE k.kullanici_id = ?
    `,

    // Admin paneli için tüm kullanıcıları sorumlu il ve talep sayılarıyla listeler
    GET_ALL_USERS: `
        SELECT k.kullanici_id, k.kullanici_adi, k.ad_soyad, k.rol, k.olusturulma_tarihi,
               COALESCE(i.il_adi, 'Tüm Türkiye') AS sorumlu_il,
               COALESCE(i.bolge, 'Genel') AS bolge,
               (SELECT COUNT(*) FROM kds_istasyon_talepleri t WHERE t.kullanici_id = k.kullanici_id) AS toplam_talep
        FROM kullanicilar k
        LEFT JOIN iller i ON k.il_id = i.il_id
        ORDER BY k.kullanici_id ASC
    `,

    // Silme öncesi kullanıcı adını kontrol eder
    GET_USERNAME_BY_ID: `
        SELECT kullanici_adi
        FROM kullanicilar
        WHERE kullanici_id = ?
    `,

    // Seçilen kullanıcıyı siler
    DELETE_USER_BY_ID: `
        DELETE FROM kullanicilar
        WHERE kullanici_id = ?
    `,

    // ---------------------------------------------------------------------
    // 4. İSTASYON KURULUM TALEPLERİ (KULLANICI <-> İLLER <-> KDS)
    // ---------------------------------------------------------------------

    // Tüm istasyon taleplerini kullanıcı ve il bilgileriyle birlikte getirir
    GET_ALL_TALEPLER: `
        SELECT t.*,
               k.kullanici_adi, k.ad_soyad, k.rol,
               i.il_adi, COALESCE(i.bolge, 'Genel') AS bolge, i.toplam_ev_sayisi
        FROM kds_istasyon_talepleri t
        JOIN kullanicilar k ON t.kullanici_id = k.kullanici_id
        JOIN iller i ON t.il_id = i.il_id
        ORDER BY t.olusturma_tarihi DESC
    `,

    // Yeni istasyon kurulum talebi kaydeder
    INSERT_TALEP: `
        INSERT INTO kds_istasyon_talepleri
        (kullanici_id, il_id, talep_istasyon_sayisi, talep_dc_soket, oncelik_nedeni, durum)
        VALUES (?, ?, ?, ?, ?, 'Beklemede')
    `,

    // Talep durumunu günceller (trg_talep_durum_log tetikleyicisi otomatik loglar)
    UPDATE_TALEP_DURUM: `
        UPDATE kds_istasyon_talepleri
        SET durum = ?
        WHERE talep_id = ?
    `
};
