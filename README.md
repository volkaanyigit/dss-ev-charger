# ⚡ Türkiye EV Şarj Altyapısı Karar Destek Sistemi (KDS)

**Türkiye EV Şarj Altyapısı Bölgesel Kapasite Analizi ve Yatırım Teşvik Planlama Karar Destek Sistemi**, elektrikli araç (EV) şarj ağı operatörlerindeki orta düzey yöneticilerin (Altyapı ve Yatırım Planlama Müdürü) **6–12 aylık taktik yatırım kararlarını** desteklemek amacıyla geliştirilmiş web tabanlı bir Karar Destek Sistemidir (DSS).

---

## 🎯 Çözdüğü 5 Temel Karar Sorunu

1. **Bölgesel Darboğaz ve 2027 Talep Tahmini (Genel Dashboard):** 2024–2026 gerçekleşen aylık aktif EV şarj talebi ile 2027 KDS tahminini karşılaştırarak mevsimsel zirveleri ve bölgesel darboğazları belirler.
2. **Coğrafi Yığılma ve Kapsama Açığı (Harita ve İstasyonlar):** Leaflet haritası, bölge/operatör filtreleri, Isı Haritası (Heatmap) ve aylık enerji tüketimi (MWh) trendiyle rakip yoğunluğunu ve kapsama açığı olan illeri görselleştirir.
3. **İl Bazlı DC Soket İhtiyacı ve What-If Analizi (KDS Karar Motoru):** Beklenen EV artış oranı (`%10–%100`) ve hedef hizmet standardı (`80–240 Araç/DC`) sürgüleriyle canlı yeniden hesaplama yapar; `sebeke_trafo_durumu` verisiyle şebeke kısıtlarını gösterir.
4. **Sınırlı İstasyon Bütçesinin İllere Dağıtımı (Lokasyon Simülatörü):** 4 farklı yatırım stratejisi (*Dengeli Dağılım, Kapsama Açığı Yüksek İller, Ana Otoyol Koridorları, Yüksek EV Talebi Olan Metropoller*) ve ağırlıklı dağıtım algoritmasıyla (`5–100` istasyon, `1 İstasyon = 4 DC`) il bazlı kurulum planı ve *Yatırım Öncesi vs Yatırım Sonrası (2027)* etki grafiği sunar.
5. **Rol Bazlı Saha Talepleri ve Onay Akışı (Yönetim Paneli):** Bölge analistlerinin yalnızca kendi sorumlu oldukları il için istasyon kurulum talebi göndermesini, yöneticinin talepleri onaylayıp/reddetmesini ve kararların MySQL Trigger ile otomatik loglanmasını sağlar.

---

## 🛠️ Teknoloji Yığını

- **Backend:** Node.js, Express.js, `mysql2` (parametreli SQL sorguları)
- **Veritabanı:** MySQL (3. Normal Form — **11 tablo**, **11 Foreign Key**, **2 SQL View**, **1 Trigger**, **2.916 satır** 3 yıllık aylık talep verisi)
- **Frontend:** HTML5, CSS3, Bootstrap 5, Vanilla JavaScript (ES6+)
- **Görselleştirme:** Chart.js (çoklu yıl karşılaştırmalı çizgi, pasta, çubuk grafikleri), Leaflet.js & Leaflet.heat

---

## 📂 Proje Yapısı

```text
kds_ev_charger/
├── server.js              # Express REST API ve backend KDS hesaplama motoru
├── queries.js             # Merkezi parametreli SQL sorguları (18 sorgu)
├── db.js                  # MySQL bağlantı havuzu (env destekli)
├── database.sql           # Tam MySQL veritabanı dökümü (tablolar, veriler, view, trigger)
├── upgrade_database.sql   # 3NF şema, View ve Trigger tanımları
├── .env.example           # Örnek ortam değişkenleri
├── package.json
└── public/
    ├── index.html         # Tek sayfa (SPA) KDS arayüzü
    └── app.js             # Dinamik grafikler, harita, sürgü What-if modeli ve simülatör
```

---

## 🚀 Kurulum ve Çalıştırma

### 1. Repoyu Klonlayın ve Bağımlılıkları Yükleyin
```bash
git clone https://github.com/volkaanyigit/dss-ev-charger.git
cd dss-ev-charger
npm install
```

### 2. Veritabanını İçe Aktarın (MySQL / XAMPP)
- MySQL sunucunuzu (ör. XAMPP) başlatın.
- `phpMyAdmin` veya MySQL CLI üzerinden `database.sql` dosyasını içe aktarın (`ev_charging_kds` veritabanını tüm tablolar, veriler, View'lar ve Trigger ile otomatik oluşturur).
- Gerekirse `.env.example` dosyasını referans alarak ortam değişkenlerini (`DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`) ayarlayın. Varsayılan olarak yerel XAMPP (`localhost`, `root`, boş şifre) ile doğrudan çalışır.

### 3. Sunucuyu Başlatın
```bash
npm start
```
Tarayıcıda **`http://localhost:3000`** adresini açın.

### Demo Giriş Bilgileri
- **Admin (Tüm Türkiye):** `admin` / `admin`
- Yeni **Analist** hesapları giriş ekranındaki *Kayıt Ol* sekmesinden il seçerek oluşturulabilir.

---

## 🔌 Başlıca API Uç Noktaları

| Metot | Endpoint | Açıklama |
| :--- | :--- | :--- |
| `GET` | `/api/iller` | 81 il ve EV filo verileri |
| `GET` | `/api/istasyonlar` | İstasyonlar, operatörler ve performans metrikleri |
| `GET` | `/api/kds/tavsiyeler` | İl bazlı 6–12 aylık KDS projeksiyonu ve DC soket önerileri |
| `GET` | `/api/kds/parametreler` | Veritabanından dinamik KDS model parametreleri |
| `GET` | `/api/kds/yillik-trend?bolge=ALL` | 2024–2026 aylık seri + 2027 KDS tahmini |
| `POST` | `/api/auth/login` & `/register` | Rol bazlı kullanıcı girişi ve kayıt |
| `GET/POST/PUT` | `/api/talepler` | Saha istasyon kurulum talepleri ve onay/ret akışı |

---

## 👤 Geliştirici

**Volkan Yiğit** — Yönetim Bilişim Sistemleri (YBS)
