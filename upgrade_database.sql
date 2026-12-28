-- =========================================================================
-- EV CHARGING KDS - PROFESYONEL 3NF VERİTABANI MİMARİSİ YÜKSELTME BETİĞİ
-- =========================================================================
USE ev_charging_kds;

-- 1. BÖLGELER (Normalize Edilmiş Ana Bölge Tablosu)
CREATE TABLE IF NOT EXISTS bolgeler (
    bolge_id INT AUTO_INCREMENT PRIMARY KEY,
    bolge_adi VARCHAR(50) NOT NULL UNIQUE,
    hedef_arac_dc_orani INT NOT NULL DEFAULT 140,
    olusturulma_zamani TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO bolgeler (bolge_adi, hedef_arac_dc_orani)
SELECT DISTINCT bolge, 140 FROM iller WHERE bolge IS NOT NULL AND bolge <> '';

-- iller tablosuna bolge_id FK ekle
ALTER TABLE iller
    ADD COLUMN IF NOT EXISTS bolge_id INT NULL AFTER bolge,
    ADD COLUMN IF NOT EXISTS guncellenme_zamani TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;

UPDATE iller i
JOIN bolgeler b ON i.bolge = b.bolge_adi
SET i.bolge_id = b.bolge_id
WHERE i.bolge_id IS NULL;

-- FK ekle (eğer yoksa)
SET @fk_exists = (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA='ev_charging_kds' AND TABLE_NAME='iller' AND CONSTRAINT_NAME='fk_iller_bolge');
SET @sql = IF(@fk_exists = 0, 'ALTER TABLE iller ADD CONSTRAINT fk_iller_bolge FOREIGN KEY (bolge_id) REFERENCES bolgeler(bolge_id) ON UPDATE CASCADE ON DELETE SET NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. OPERATÖRLER (Normalize Edilmiş Şarj Ağı Operatörleri)
CREATE TABLE IF NOT EXISTS operatorler (
    operator_id INT AUTO_INCREMENT PRIMARY KEY,
    operator_adi VARCHAR(60) NOT NULL UNIQUE,
    maks_guc_kw INT NOT NULL DEFAULT 180,
    desteklenen_soket ENUM('AC', 'DC', 'AC/DC') NOT NULL DEFAULT 'AC/DC',
    aktif TINYINT(1) NOT NULL DEFAULT 1,
    olusturulma_zamani TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO operatorler (operator_adi, maks_guc_kw, desteklenen_soket)
SELECT DISTINCT operator,
    CASE
        WHEN operator LIKE '%Tesla%' THEN 250
        WHEN operator LIKE '%Trugo%' THEN 300
        WHEN operator LIKE '%ZES%' THEN 180
        WHEN operator LIKE '%Eşarj%' THEN 180
        ELSE 120
    END,
    'AC/DC'
FROM istasyonlar WHERE operator IS NOT NULL AND operator <> '';

-- istasyonlar tablosuna operator_id FK ekle
ALTER TABLE istasyonlar
    ADD COLUMN IF NOT EXISTS operator_id INT NULL AFTER operator,
    ADD COLUMN IF NOT EXISTS guncellenme_zamani TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;

UPDATE istasyonlar ist
JOIN operatorler op ON ist.operator = op.operator_adi
SET ist.operator_id = op.operator_id
WHERE ist.operator_id IS NULL;

SET @fk_exists = (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA='ev_charging_kds' AND TABLE_NAME='istasyonlar' AND CONSTRAINT_NAME='fk_istasyonlar_operator');
SET @sql = IF(@fk_exists = 0, 'ALTER TABLE istasyonlar ADD CONSTRAINT fk_istasyonlar_operator FOREIGN KEY (operator_id) REFERENCES operatorler(operator_id) ON UPDATE CASCADE ON DELETE SET NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. ŞEBEKE & TRAFO KAPASİTE DURUMU (İl Bazlı Altyapı Kısıtları)
CREATE TABLE IF NOT EXISTS sebeke_trafo_durumu (
    trafo_id INT AUTO_INCREMENT PRIMARY KEY,
    il_id INT NOT NULL UNIQUE,
    toplam_trafo_kapasite_mva DECIMAL(8,2) NOT NULL DEFAULT 50.00,
    kullanilan_kapasite_mva DECIMAL(8,2) NOT NULL DEFAULT 25.00,
    uygunluk_durumu ENUM('Uygun', 'Sinirda', 'Yetersiz') NOT NULL DEFAULT 'Uygun',
    son_denetim_tarihi DATE NOT NULL,
    CONSTRAINT fk_trafo_il FOREIGN KEY (il_id) REFERENCES iller(il_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO sebeke_trafo_durumu (il_id, toplam_trafo_kapasite_mva, kullanilan_kapasite_mva, uygunluk_durumu, son_denetim_tarihi)
SELECT
    i.il_id,
    ROUND(GREATEST(20, i.toplam_ev_sayisi * 0.015), 2),
    ROUND(GREATEST(8, i.toplam_ev_sayisi * 0.009), 2),
    CASE
        WHEN i.toplam_ev_sayisi > 10000 THEN 'Sinirda'
        WHEN i.toplam_ev_sayisi > 2500 THEN 'Uygun'
        ELSE 'Uygun'
    END,
    CURDATE()
FROM iller i;

-- 4. EV TALEP GEÇMİŞİ (Zaman Serisi - İl Bazlı Geçmiş EV Büyüme Verisi)
CREATE TABLE IF NOT EXISTS ev_talep_gecmisi (
    gecmis_id INT AUTO_INCREMENT PRIMARY KEY,
    il_id INT NOT NULL,
    yil SMALLINT UNSIGNED NOT NULL,
    donem_ay TINYINT UNSIGNED NOT NULL,
    kayitli_ev_sayisi INT NOT NULL DEFAULT 0,
    aylik_buyume_orani DECIMAL(5,2) NOT NULL DEFAULT 4.50,
    UNIQUE KEY uq_il_yil_ay (il_id, yil, donem_ay),
    CONSTRAINT fk_gecmis_il FOREIGN KEY (il_id) REFERENCES iller(il_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO ev_talep_gecmisi (il_id, yil, donem_ay, kayitli_ev_sayisi, aylik_buyume_orani)
SELECT il_id, 2025, 6, ROUND(toplam_ev_sayisi * 0.72), 4.20 FROM iller
UNION ALL
SELECT il_id, 2025, 12, ROUND(toplam_ev_sayisi * 0.88), 4.80 FROM iller
UNION ALL
SELECT il_id, 2026, 6, toplam_ev_sayisi, 5.10 FROM iller;

-- 5. KDS PARAMETRELERİ (Karar Motoru & Simülatör Eşik Değerleri)
CREATE TABLE IF NOT EXISTS kds_parametreleri (
    parametre_id SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    kod VARCHAR(40) NOT NULL UNIQUE,
    etiket VARCHAR(80) NOT NULL,
    aciklama VARCHAR(255) NULL,
    kontrol_tipi ENUM('slider', 'select', 'number') NOT NULL DEFAULT 'number',
    min_deger DECIMAL(8,2) NOT NULL DEFAULT 0.00,
    max_deger DECIMAL(8,2) NOT NULL DEFAULT 1000.00,
    adim DECIMAL(6,2) NOT NULL DEFAULT 1.00,
    varsayilan_deger DECIMAL(8,2) NOT NULL,
    birim VARCHAR(20) NOT NULL,
    aktif TINYINT(1) NOT NULL DEFAULT 1,
    guncellenme_zamani TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO kds_parametreleri (kod, etiket, aciklama, kontrol_tipi, min_deger, max_deger, adim, varsayilan_deger, birim) VALUES
('EV_ARTIS_ORANI', 'EV Filo Artış Projeksiyonu', 'Orta vadeli karar destek tahmini için beklenen EV artış yüzdesi', 'slider', 10.00, 100.00, 5.00, 50.00, '%'),
('HEDEF_ARAC_DC_ORANI', 'Hedef Araç / DC Soket Oranı', 'AB AFIR standardına göre 1 DC sokete düşen ideal araç sayısı', 'number', 80.00, 250.00, 10.00, 140.00, 'Araç/DC'),
('KRITIK_ESIK_ORANI', 'Kritik Darboğaz Eşiği', 'Bu oranın üzerindeki iller kritik öncelikli olarak işaretlenir', 'number', 200.00, 500.00, 25.00, 300.00, 'Araç/DC'),
('SIM_ISTASYON_MIN', 'Minimum İstasyon Hedefi', 'Lokasyon simülatörü alt sınırı', 'slider', 1.00, 10.00, 1.00, 5.00, 'İstasyon'),
('SIM_ISTASYON_MAX', 'Maksimum İstasyon Hedefi', 'Lokasyon simülatörü üst sınırı', 'slider', 15.00, 50.00, 5.00, 30.00, 'İstasyon');

-- 6. KULLANICILAR & TALEPLER İYİLEŞTİRMELERİ
ALTER TABLE kullanicilar
    ADD COLUMN IF NOT EXISTS aktif TINYINT(1) NOT NULL DEFAULT 1 AFTER rol,
    ADD COLUMN IF NOT EXISTS son_giris_zamani DATETIME NULL AFTER aktif,
    ADD COLUMN IF NOT EXISTS guncellenme_zamani TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;

ALTER TABLE kds_istasyon_talepleri
    ADD COLUMN IF NOT EXISTS onaylayan_kullanici_id INT NULL AFTER durum,
    ADD COLUMN IF NOT EXISTS guncellenme_zamani TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;

SET @fk_exists = (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA='ev_charging_kds' AND TABLE_NAME='kds_istasyon_talepleri' AND CONSTRAINT_NAME='fk_talep_onaylayan');
SET @sql = IF(@fk_exists = 0, 'ALTER TABLE kds_istasyon_talepleri ADD CONSTRAINT fk_talep_onaylayan FOREIGN KEY (onaylayan_kullanici_id) REFERENCES kullanicilar(kullanici_id) ON DELETE SET NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 7. SİSTEM İŞLEM LOGLARI (Denetim & İzlenebilirlik Tablosu)
CREATE TABLE IF NOT EXISTS sistem_islem_loglari (
    log_id INT AUTO_INCREMENT PRIMARY KEY,
    kullanici_id INT NULL,
    islem_turu VARCHAR(50) NOT NULL,
    detay VARCHAR(255) NOT NULL,
    olusturma_zamani TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_log_kullanici FOREIGN KEY (kullanici_id) REFERENCES kullanicilar(kullanici_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. VERİTABANI GÖRÜNÜMLERİ (VIEWS)
CREATE OR REPLACE VIEW v_bolgesel_altyapi_ozet AS
SELECT
    b.bolge_id,
    b.bolge_adi,
    COUNT(DISTINCT i.il_id) AS il_sayisi,
    COALESCE(SUM(i.toplam_ev_sayisi), 0) AS toplam_ev,
    COUNT(DISTINCT ist.istasyon_id) AS toplam_istasyon,
    COALESCE(SUM(ist.dc_soket_sayisi), 0) AS toplam_dc_soket,
    COALESCE(SUM(ist.ac_soket_sayisi), 0) AS toplam_ac_soket,
    CASE
        WHEN COALESCE(SUM(ist.dc_soket_sayisi), 0) > 0
        THEN ROUND(COALESCE(SUM(i.toplam_ev_sayisi), 0) / SUM(ist.dc_soket_sayisi))
        ELSE 0
    END AS arac_dc_orani
FROM bolgeler b
LEFT JOIN iller i ON b.bolge_id = i.bolge_id
LEFT JOIN istasyonlar ist ON i.il_id = ist.il_id
GROUP BY b.bolge_id, b.bolge_adi;

CREATE OR REPLACE VIEW v_il_kds_analiz AS
SELECT
    i.il_id,
    i.il_adi,
    b.bolge_adi,
    i.toplam_ev_sayisi,
    COUNT(ist.istasyon_id) AS istasyon_sayisi,
    COALESCE(SUM(ist.dc_soket_sayisi), 0) AS mevcut_dc_soket,
    COALESCE(SUM(ist.ac_soket_sayisi), 0) AS mevcut_ac_soket,
    t.toplam_trafo_kapasite_mva,
    t.kullanilan_kapasite_mva,
    t.uygunluk_durumu AS trafo_durumu
FROM iller i
LEFT JOIN bolgeler b ON i.bolge_id = b.bolge_id
LEFT JOIN istasyonlar ist ON i.il_id = ist.il_id
LEFT JOIN sebeke_trafo_durumu t ON i.il_id = t.il_id
GROUP BY i.il_id, i.il_adi, b.bolge_adi, i.toplam_ev_sayisi, t.toplam_trafo_kapasite_mva, t.kullanilan_kapasite_mva, t.uygunluk_durumu;

-- 9. OTOMATİK DENETİM TETİKLEYİCİSİ (TRIGGER)
DROP TRIGGER IF EXISTS trg_talep_durum_log;
DELIMITER $$
CREATE TRIGGER trg_talep_durum_log
AFTER UPDATE ON kds_istasyon_talepleri
FOR EACH ROW
BEGIN
    IF OLD.durum <> NEW.durum THEN
        INSERT INTO sistem_islem_loglari (kullanici_id, islem_turu, detay)
        VALUES (
            COALESCE(NEW.onaylayan_kullanici_id, NEW.kullanici_id),
            'TALEP_DURUM_DEGISIKLIGI',
            CONCAT('Talep #', NEW.talep_id, ' durumu "', OLD.durum, '" -> "', NEW.durum, '" olarak güncellendi.')
        );
    END IF;
END$$
DELIMITER ;
