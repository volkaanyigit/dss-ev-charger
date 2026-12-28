# ⚡ Turkey EV Charging Infrastructure Decision Support System (DSS)

<p align="center">
  <a href="#english">English</a> • <a href="#türkçe">Türkçe</a>
</p>

---

<a id="english"></a>

## 🇬🇧 English

**Turkey EV Charging Infrastructure Regional Capacity Analysis & Investment Planning Decision Support System (DSS)** is a web-based decision support platform built for mid-level managers (Infrastructure & Investment Planning Manager) at an EV charging network operator to support **6–12 month tactical investment decisions**.

### 🎯 5 Core Decision Problems Solved

1. **Regional Bottlenecks & 2027 Demand Forecast (Dashboard):** Compares 2024–2026 monthly active EV charging demand against 2027 DSS projections to identify seasonal peaks and regional capacity bottlenecks.
2. **Geographic Clustering & Coverage Gaps (Map & Stations):** Visualizes station distribution, competitor density, coverage gaps via Leaflet Heatmap, and monthly charging energy consumption (MWh) forecasts by region.
3. **Province-Level DC Socket Planning & What-If Analysis (DSS Engine):** Provides interactive sliders for expected EV growth (`10%–100%`) and target service standard (`80–240 EV/DC`) with real-time recalculation, alongside grid transformer load constraints (`sebeke_trafo_durumu`).
4. **Station Allocation Under Limited Capacity (Location Simulator):** Distributes `5–100` new stations (`1 Station = 4 DC sockets`) across priority provinces using 4 selectable strategies (*Balanced, Coverage Gaps, Highway Corridors, High-Demand Metros*) and displays a *Before vs. After Investment (2027)* load comparison chart.
5. **Role-Based Field Requests & Approval Workflow (Admin Panel):** Regional analysts can submit station requests strictly for their assigned province, while admins review, approve, or reject requests with automatic audit logging via a MySQL Trigger.

### 🛠️ Tech Stack

- **Backend:** Node.js, Express.js, `mysql2` (parameterized SQL queries)
- **Database:** MySQL (3rd Normal Form — **11 tables**, **11 Foreign Keys**, **2 SQL Views**, **1 Trigger**, **2,916 rows** of 3-year monthly demand data)
- **Frontend:** HTML5, CSS3, Bootstrap 5, Vanilla JavaScript (ES6+)
- **Visualization:** Chart.js, Leaflet.js & Leaflet.heat

### 📂 Project Structure

```text
dss-ev-charger/
├── server.js              # Express REST API & backend DSS calculation engine
├── queries.js             # Centralized parameterized SQL queries (18 queries)
├── db.js                  # MySQL connection pool (env-ready)
├── database.sql           # Full MySQL dump (tables, seed data, views, trigger)
├── upgrade_database.sql   # 3NF schema, Views, and Trigger definitions
├── .env.example           # Example environment variables
├── package.json
└── public/
    ├── index.html         # Single-page DSS interface
    └── app.js             # Charts, map, interactive What-If model & simulator
```

### 🚀 Getting Started

1. **Clone and install dependencies:**
   ```bash
   git clone https://github.com/volkaanyigit/dss-ev-charger.git
   cd dss-ev-charger
   npm install
   ```
2. **Import the database (MySQL / XAMPP):**
   - Start MySQL and import `database.sql` via `phpMyAdmin` or MySQL CLI (automatically creates `ev_charging_kds` with all tables, data, views, and trigger).
   - Optionally configure environment variables using `.env.example` (`DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`). Defaults work out of the box with local XAMPP (`localhost`, `root`, empty password).
3. **Run the server:**
   ```bash
   npm start
   ```
   Open **`http://localhost:3000`** in your browser.
4. **Demo Credentials:**
   - **Admin (All Turkey):** `admin` / `admin`
   - New **Analyst** accounts can be created via the *Register* tab by selecting an assigned province.

### 🔌 Main API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/iller` | 81 provinces and EV fleet metrics |
| `GET` | `/api/istasyonlar` | Charging stations, operators, and performance metrics |
| `GET` | `/api/kds/tavsiyeler` | Province-level 6–12 month DSS projections and DC socket recommendations |
| `GET` | `/api/kds/parametreler` | Dynamic DSS model parameters loaded from MySQL |
| `GET` | `/api/kds/yillik-trend?bolge=ALL` | 2024–2026 monthly series + 2027 DSS forecast |
| `POST` | `/api/auth/login` & `/register` | Role-based authentication and registration |
| `GET/POST/PUT` | `/api/talepler` | Field station installation requests and approval workflow |

### 👤 Developer

**Volkan Yigit**

---

<a id="türkçe"></a>

## 🇹🇷 Türkçe

**Türkiye EV Şarj Altyapısı Bölgesel Kapasite Analizi ve Yatırım Teşvik Planlama Karar Destek Sistemi**, elektrikli araç (EV) şarj ağı operatörlerindeki orta düzey yöneticilerin (Altyapı ve Yatırım Planlama Müdürü) **6–12 aylık taktik yatırım kararlarını** desteklemek amacıyla geliştirilmiş web tabanlı bir Karar Destek Sistemidir (KDS).

### 🎯 Çözdüğü 5 Temel Karar Sorunu

1. **Bölgesel Darboğaz ve 2027 Talep Tahmini (Genel Dashboard):** 2024–2026 gerçekleşen aylık aktif EV şarj talebi ile 2027 KDS tahminini karşılaştırarak mevsimsel zirveleri ve bölgesel darboğazları belirler.
2. **Coğrafi Yığılma ve Kapsama Açığı (Harita ve İstasyonlar):** Leaflet haritası, bölge/operatör filtreleri, Isı Haritası (Heatmap) ve aylık enerji tüketimi (MWh) trendiyle rakip yoğunluğunu ve kapsama açığı olan illeri görselleştirir.
3. **İl Bazlı DC Soket İhtiyacı ve What-If Analizi (KDS Karar Motoru):** Beklenen EV artış oranı (`%10–%100`) ve hedef hizmet standardı (`80–240 Araç/DC`) sürgüleriyle canlı yeniden hesaplama yapar; `sebeke_trafo_durumu` verisiyle şebeke kısıtlarını gösterir.
4. **Sınırlı İstasyon Bütçesinin İllere Dağıtımı (Lokasyon Simülatörü):** 4 farklı yatırım stratejisi (*Dengeli Dağılım, Kapsama Açığı Yüksek İller, Ana Otoyol Koridorları, Yüksek EV Talebi Olan Metropoller*) ve ağırlıklı dağıtım algoritmasıyla (`5–100` istasyon, `1 İstasyon = 4 DC`) il bazlı kurulum planı ve *Yatırım Öncesi vs Yatırım Sonrası (2027)* etki grafiği sunar.
5. **Rol Bazlı Saha Talepleri ve Onay Akışı (Yönetim Paneli):** Bölge analistlerinin yalnızca kendi sorumlu oldukları il için istasyon kurulum talebi göndermesini, yöneticinin talepleri onaylayıp/reddetmesini ve kararların MySQL Trigger ile otomatik loglanmasını sağlar.

### 🛠️ Teknoloji Yığını

- **Backend:** Node.js, Express.js, `mysql2` (parametreli SQL sorguları)
- **Veritabanı:** MySQL (3. Normal Form — **11 tablo**, **11 Foreign Key**, **2 SQL View**, **1 Trigger**, **2.916 satır** 3 yıllık aylık talep verisi)
- **Frontend:** HTML5, CSS3, Bootstrap 5, Vanilla JavaScript (ES6+)
- **Görselleştirme:** Chart.js, Leaflet.js & Leaflet.heat

### 🚀 Kurulum ve Çalıştırma

1. **Repoyu klonlayın ve bağımlılıkları yükleyin:**
   ```bash
   git clone https://github.com/volkaanyigit/dss-ev-charger.git
   cd dss-ev-charger
   npm install
   ```
2. **Veritabanını içe aktarın (MySQL / XAMPP):**
   - MySQL sunucunuzu başlatın ve `database.sql` dosyasını `phpMyAdmin` veya MySQL CLI üzerinden içe aktarın (`ev_charging_kds` veritabanını tüm tablolar, veriler, View'lar ve Trigger ile otomatik oluşturur).
   - İsteğe bağlı olarak `.env.example` dosyasını referans alıp ortam değişkenlerini ayarlayabilirsiniz. Varsayılan ayarlar yerel XAMPP (`localhost`, `root`, boş şifre) ile doğrudan çalışır.
3. **Sunucuyu başlatın:**
   ```bash
   npm start
   ```
   Tarayıcıda **`http://localhost:3000`** adresini açın.
4. **Demo Giriş Bilgileri:**
   - **Admin (Tüm Türkiye):** `admin` / `admin`
   - Yeni **Analist** hesapları giriş ekranındaki *Kayıt Ol* sekmesinden il seçerek oluşturulabilir.

### 🔌 Başlıca API Uç Noktaları

| Metot | Endpoint | Açıklama |
| :--- | :--- | :--- |
| `GET` | `/api/iller` | 81 il ve EV filo verileri |
| `GET` | `/api/istasyonlar` | İstasyonlar, operatörler ve performans metrikleri |
| `GET` | `/api/kds/tavsiyeler` | İl bazlı 6–12 aylık KDS projeksiyonu ve DC soket önerileri |
| `GET` | `/api/kds/parametreler` | Veritabanından dinamik KDS model parametreleri |
| `GET` | `/api/kds/yillik-trend?bolge=ALL` | 2024–2026 aylık seri + 2027 KDS tahmini |
| `POST` | `/api/auth/login` & `/register` | Rol bazlı kullanıcı girişi ve kayıt |
| `GET/POST/PUT` | `/api/talepler` | Saha istasyon kurulum talepleri ve onay/ret akışı |

### 👤 Geliştirici

**Volkan Yigit**
