const express = require('express');
const cors = require('cors');
const path = require('path');
const db = require('./db');
const SQL = require('./queries'); // Tüm SQL sorguları queries.js dosyasından gelir

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 1. İLLERİ VE İSTATİSTİKLERİ GETİR
app.get('/api/iller', async (req, res) => {
    try {
        const [rows] = await db.query(SQL.GET_ILLER);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 2. İSTASYONLARI HARİTA VE METRİKLER İÇİN GETİR (Operatör & Performans Verileriyle)
app.get('/api/istasyonlar', async (req, res) => {
    try {
        const [rows] = await db.query(SQL.GET_ISTASYONLAR);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 3. KDS AKILLI TAVSİYE MOTORU (ORTA DÜZEY YÖNETİCİ PLANLAMA MODELİ)
app.get('/api/kds/tavsiyeler', async (req, res) => {
    try {
        // KDS parametrelerini veritabanından oku
        const [paramRows] = await db.query(SQL.GET_KDS_PARAM_VALUES);
        const params = {};
        paramRows.forEach(p => { params[p.kod] = parseFloat(p.varsayilan_deger); });
        const artisCarpan = 1 + ((params.EV_ARTIS_ORANI || 50) / 100);
        const hedefOran = params.HEDEF_ARAC_DC_ORANI || 140;

        const [iller] = await db.query(SQL.GET_KDS_IL_ANALIZ);

        const oneriler = iller.map(il => {
            const ev = parseInt(il.toplam_ev_sayisi) || 0;
            const dc = parseInt(il.mevcut_dc_soket) || 0;
            const istSayisi = parseInt(il.istasyon_sayisi) || 0;
            const oran = dc > 0 ? Math.round(ev / dc) : (ev > 0 ? 9999 : 0);

            // Orta Düzey Yönetici EV Artış Projeksiyonu (kds_parametreleri tablosundan)
            const evTahmini = Math.round(ev * artisCarpan);
            const riskOrani = dc > 0 ? Math.round(evTahmini / dc) : 9999;

            // Hedef: AB/AFIR standardına ulaşmak için eklenecek DC soket
            let onerilenDC = 0;
            if (dc === 0 && ev > 0) {
                onerilenDC = Math.max(4, Math.ceil(evTahmini / hedefOran));
            } else if (riskOrani > hedefOran) {
                onerilenDC = Math.max(0, Math.ceil(evTahmini / hedefOran) - dc);
            }

            let oncelik = 'Dengeli';
            let oncelikSkoru = 0;
            if (dc === 0 && ev > 0) {
                oncelik = 'Kritik';
                oncelikSkoru = 98;
            } else if (oran > 300 || riskOrani > 400) {
                oncelik = 'Kritik';
                oncelikSkoru = Math.min(95, Math.round(70 + Math.min(oran, 1000) / 20));
            } else if (oran > 150 || riskOrani > 220) {
                oncelik = 'Öncelikli';
                oncelikSkoru = Math.round(40 + (oran - 150) / 6);
            } else {
                oncelik = 'Dengeli';
                oncelikSkoru = Math.max(5, Math.round(oran / 10));
            }

            let gerekce = '';
            if (dc === 0) {
                gerekce = 'İlde hiç DC hızlı şarj noktası yok; ilk istasyon yatırımı yapılmalı.';
            } else if (oran > 300) {
                gerekce = `Yüksek talep yoğunluğu (${oran} araç/DC). +${onerilenDC} DC soket eklenmeli.`;
            } else if (riskOrani > 220) {
                gerekce = `Tahmini oran ${riskOrani} araç/DC'ye çıkacak; +${onerilenDC} DC kapasite artırımı önerilir.`;
            } else {
                gerekce = `Mevcut kapasite dengeli, +${onerilenDC} DC ile hedef standart korunur.`;
            }

            return {
                il_id: il.il_id,
                il_adi: il.il_adi,
                bolge: il.bolge || 'Diğer',
                lat: il.lat,
                lng: il.lng,
                ev_sayisi: ev,
                ev_tahmini: evTahmini,
                mevcut_dc: dc,
                istasyon_sayisi: istSayisi,
                trafo_durumu: il.trafo_durumu || 'Uygun',
                oran_raw: oran,
                risk_orani: riskOrani === 9999 ? '∞' : `${riskOrani} Araç/DC`,
                risk_orani_raw: riskOrani,
                onerilen_dc: onerilenDC,
                oncelik: oncelik,
                oncelik_skoru: oncelikSkoru,
                gerekce: gerekce
            };
        })
        .filter(o => o.onerilen_dc > 0)
        .sort((a, b) => b.oncelik_skoru - a.oncelik_skoru);

        res.json(oneriler);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 3b. KDS MODEL PARAMETRELERİNİ GETİR
app.get('/api/kds/parametreler', async (req, res) => {
    try {
        const [rows] = await db.query(SQL.GET_KDS_PARAMETRELER);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 3c. YILLARA GÖRE AYLIK ŞARJ TALEBİ VE GELECEK YIL TAHMİNİ (2024-2026 + 2027 Tahmini)
app.get('/api/kds/yillik-trend', async (req, res) => {
    try {
        const bolge = req.query.bolge || 'ALL';
        const [paramRows] = await db.query(SQL.GET_EV_ARTIS_ORANI);
        const artisOrani = paramRows.length ? parseFloat(paramRows[0].varsayilan_deger) : 50;
        const tahminCarpan = 1 + (artisOrani / 100);

        const [rows] = (bolge && bolge !== 'ALL')
            ? await db.query(SQL.GET_YILLIK_TREND_BY_BOLGE, [bolge])
            : await db.query(SQL.GET_YILLIK_TREND_ALL);

        const yillar = { 2024: Array(12).fill(0), 2025: Array(12).fill(0), 2026: Array(12).fill(0) };
        rows.forEach(r => {
            if (yillar[r.yil] && r.donem_ay >= 1 && r.donem_ay <= 12) {
                yillar[r.yil][r.donem_ay - 1] = parseInt(r.toplam_talep) || 0;
            }
        });
        const tahmin2027 = yillar[2026].map(v => Math.round(v * tahminCarpan));

        res.json({
            bolge,
            artis_orani: artisOrani,
            aylar: ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'],
            seriler: {
                2024: yillar[2024],
                2025: yillar[2025],
                2026: yillar[2026],
                tahmin_2027: tahmin2027
            }
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================
// 4. KULLANICI YÖNETİMİ & KİMLİK DOĞRULAMA (AUTH & RBAC)
// ============================================================

// Kullanıcı Girişi (Login)
app.post('/api/auth/login', async (req, res) => {
    try {
        const { kullanici_adi, sifre } = req.body;
        if (!kullanici_adi || !sifre) {
            return res.status(400).json({ success: false, message: 'Kullanıcı adı ve şifre zorunludur.' });
        }

        const [rows] = await db.query(SQL.AUTH_LOGIN, [kullanici_adi.trim(), sifre.trim()]);
        if (rows.length === 0) {
            return res.status(401).json({ success: false, message: 'Hatalı kullanıcı adı veya şifre!' });
        }

        const user = rows[0];
        await db.query(SQL.UPDATE_LAST_LOGIN, [user.kullanici_id]);
        await db.query(SQL.INSERT_SISTEM_LOG, [
            user.kullanici_id,
            'KULLANICI_GIRISI',
            `${user.kullanici_adi} (${user.rol}) sisteme giriş yaptı.`
        ]);

        res.json({
            success: true,
            message: `Hoş geldiniz, ${user.ad_soyad || user.kullanici_adi}!`,
            user
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Yeni Kullanıcı Kaydı (Register)
app.post('/api/auth/register', async (req, res) => {
    try {
        const { kullanici_adi, sifre, ad_soyad, il_id } = req.body;
        if (!kullanici_adi || !sifre) {
            return res.status(400).json({ success: false, message: 'Kullanıcı adı ve şifre gereklidir.' });
        }

        const [existing] = await db.query(SQL.CHECK_USERNAME_EXISTS, [kullanici_adi.trim()]);
        if (existing.length > 0) {
            return res.status(400).json({ success: false, message: 'Bu kullanıcı adı zaten kullanılıyor.' });
        }

        const secilenIlId = il_id ? parseInt(il_id) : null;
        const [result] = await db.query(SQL.INSERT_USER, [
            kullanici_adi.trim(),
            sifre.trim(),
            ad_soyad?.trim() || kullanici_adi.trim(),
            secilenIlId
        ]);

        const [newUsers] = await db.query(SQL.GET_USER_BY_ID, [result.insertId]);
        res.json({
            success: true,
            message: 'Kayıt başarılı! Hesabınız oluşturuldu.',
            user: newUsers[0]
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Tüm Kullanıcıları Getir (Admin)
app.get('/api/auth/users', async (req, res) => {
    try {
        const [rows] = await db.query(SQL.GET_ALL_USERS);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Kullanıcı Sil (Admin)
app.delete('/api/auth/users/:id', async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        const [user] = await db.query(SQL.GET_USERNAME_BY_ID, [id]);
        if (user.length === 0) return res.status(404).json({ message: 'Kullanıcı bulunamadı.' });
        if (user[0].kullanici_adi === 'admin') {
            return res.status(403).json({ message: 'Ana admin hesabı silinemez!' });
        }
        await db.query(SQL.DELETE_USER_BY_ID, [id]);
        res.json({ success: true, message: 'Kullanıcı silindi.' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================
// 5. İLİŞKİSEL İSTASYON TALEPLERİ (KULLANICI <-> İLLER <-> KDS)
// ============================================================

// Tüm Talepleri Getir
app.get('/api/talepler', async (req, res) => {
    try {
        const [rows] = await db.query(SQL.GET_ALL_TALEPLER);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Yeni İstasyon Kurulum Talebi Oluştur
app.post('/api/talepler', async (req, res) => {
    try {
        const { kullanici_id, il_id, talep_istasyon_sayisi, talep_dc_soket, oncelik_nedeni } = req.body;
        if (!kullanici_id || !il_id) {
            return res.status(400).json({ success: false, message: 'Kullanıcı ve İl seçimi zorunludur.' });
        }

        // Yetki kontrolü: Analist yalnızca sorumlu olduğu il için talep gönderebilir
        const [uRows] = await db.query(SQL.GET_USER_BY_ID, [parseInt(kullanici_id)]);
        if (uRows.length > 0) {
            const u = uRows[0];
            if (u.rol !== 'Admin' && u.il_id && parseInt(u.il_id) !== parseInt(il_id)) {
                return res.status(403).json({
                    success: false,
                    message: `Yetkisiz işlem: Yalnızca sorumlu olduğunuz il (${u.il_adi}) için talep oluşturabilirsiniz.`
                });
            }
        }

        const istSay = Math.max(1, parseInt(talep_istasyon_sayisi) || 1);
        const dcSay = istSay * 4; // Standart: 1 İstasyon = 4 DC Soket
        const [result] = await db.query(SQL.INSERT_TALEP, [
            parseInt(kullanici_id),
            parseInt(il_id),
            istSay,
            dcSay,
            oncelik_nedeni || 'Kullanıcı tarafından KDS üzerinden iletilen istasyon ihtiyacı bildirimi.'
        ]);

        res.json({
            success: true,
            message: 'İstasyon kurulum talebiniz KDS veritabanına kaydedildi.',
            talep_id: result.insertId
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Talep Durumunu Güncelle (Admin: Onayla / Reddet)
app.patch('/api/talepler/:id/durum', async (req, res) => {
    try {
        const talepId = parseInt(req.params.id);
        const { durum } = req.body;
        if (!['Onaylandı', 'Reddedildi', 'Beklemede'].includes(durum)) {
            return res.status(400).json({ success: false, message: 'Geçersiz durum!' });
        }

        await db.query(SQL.UPDATE_TALEP_DURUM, [durum, talepId]);
        res.json({ success: true, message: `Talep #${talepId} durumu '${durum}' olarak güncellendi.` });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

const PORT = 3000;
app.listen(PORT, () => console.log(`🚀 KDS Sunucu http://localhost:${PORT} üzerinde çalışıyor`));
