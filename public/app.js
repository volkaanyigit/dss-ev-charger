// =========================================================================
// 1. DURUM DEĞİŞKENLERİ VE YARDIMCI FONKSİYONLAR
// =========================================================================
let map, markersLayer, heatLayer = null, isHeatmapActive = false;
let tumIller = [], tumIstasyonlar = [], tumKdsTavsiyeleri = [];
let chartBolgeInstance = null, chartOperatorInstance = null, chartSimInstance = null;
const trendCharts = {};
const AYLAR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const SEZON_KATSAYI = [0.82, 0.85, 0.90, 0.96, 1.04, 1.16, 1.24, 1.26, 1.14, 1.02, 0.92, 0.88];
let currentChartMode = 'dc', currentRegion = 'ALL', currentUser = null;
let kdsDefaultGrowth = 50, kdsDefaultTargetRatio = 140;

// Türkiye coğrafi sınırları (haritayı Türkiye dışına taşmaması için kilitler)
const TURKEY_BOUNDS = L.latLngBounds(L.latLng(35.4, 25.5), L.latLng(42.6, 45.0));
// Otoyol ve ana kavşak illeri (Lokasyon Simülatörü 'Transit' stratejisi için)
const TRANSIT_ILLER = ['Bolu', 'Sakarya', 'Afyonkarahisar', 'Aksaray', 'Eskişehir', 'Bilecik', 'Düzce', 'Balıkesir', 'Manisa', 'Kırıkkale', 'Kocaeli'];
// Operatör marka renkleri (Dashboard çubuk grafiği için)
const BRAND_COLORS = { 'Tesla Supercharger': '#e82127', 'Trugo': '#10b981', 'ZES': '#f97316', 'Eşarj': '#0284c7', 'Voltrun': '#8b5cf6', 'Astor Şarj': '#eab308', 'Sharz.net': '#06b6d4', 'Beefull': '#14b8a6' };

// Kısa DOM, sayı formatlama ve API yardımcıları
const $ = id => document.getElementById(id);
const setText = (id, val) => { if ($(id)) $(id).innerText = val; };
const fmt = n => (Number(n) || 0).toLocaleString('tr-TR');
const apiJson = (url, opts) => fetch(url, opts).then(r => r.json());
const sendJson = (url, body, method = 'POST') => apiJson(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const showMsg = (id, msg, cls) => { const e = $(id); if (!e) return; if (cls) e.className = cls; e.textContent = msg; e.style.display = ''; };

// Türkçe karakterleri ve boşlukları eşitleyen metin normalleştirici (arama ve filtrelerde kullanılır)
function cleanText(str) {
    if (!str || str === 'undefined' || str === 'null') return '';
    return str.toString().trim().replace(/[İI]/g, 'i').toLowerCase()
        .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u')
        .replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/\s+/g, ' ').trim();
}

// İl açılır listelerini (kayıt ekranı ve talep modalı) alfabetik olarak doldurur
function fillIlDropdown(selectId, iller, placeholder) {
    const sel = $(selectId);
    if (!sel || !iller.length) return;
    if (placeholder) sel.innerHTML = `<option value="">${placeholder}</option>`;
    [...iller].sort((a, b) => a.il_adi.localeCompare(b.il_adi, 'tr')).forEach(il => {
        const opt = document.createElement('option');
        opt.value = il.il_id;
        opt.textContent = il.il_adi;
        sel.appendChild(opt);
    });
}

// =========================================================================
// 2. KİMLİK DOĞRULAMA VE OTURUM YÖNETİMİ (AUTH & RBAC)
// =========================================================================

// Giriş Yap / Kayıt Ol sekmeleri arasında geçiş yapar
function switchAuthTab(tab) {
    $('loginForm').style.display = tab === 'login' ? '' : 'none';
    $('registerForm').style.display = tab === 'register' ? '' : 'none';
    $('tabLoginBtn').classList.toggle('active', tab === 'login');
    $('tabRegisterBtn').classList.toggle('active', tab === 'register');
}

// Kullanıcı adı ve şifre ile oturum açar, sonucu sessionStorage'a kaydeder
async function doLogin() {
    const user = $('loginUser').value.trim(), pass = $('loginPass').value.trim();
    $('loginError').style.display = 'none';
    if (!user || !pass) return showMsg('loginError', 'Lütfen kullanıcı adı ve şifre girin.');
    try {
        const data = await sendJson('/api/auth/login', { kullanici_adi: user, sifre: pass });
        if (data.success) {
            currentUser = data.user;
            sessionStorage.setItem('kdsUser', JSON.stringify(currentUser));
            applySession();
        } else showMsg('loginError', data.message || 'Giriş başarısız.');
    } catch { showMsg('loginError', 'Sunucuya bağlanılamadı.'); }
}

// Yeni Analist kullanıcısı kaydeder
async function doRegister() {
    const adSoyad = $('regAdSoyad').value.trim(), user = $('regUser').value.trim(), pass = $('regPass').value.trim(), ilId = $('regIl').value;
    $('registerError').style.display = 'none';
    $('registerSuccess').style.display = 'none';
    if (!user || !pass) return showMsg('registerError', 'Kullanıcı adı ve şifre zorunludur.');
    try {
        const data = await sendJson('/api/auth/register', { kullanici_adi: user, sifre: pass, ad_soyad: adSoyad, il_id: ilId || null });
        if (data.success) {
            showMsg('registerSuccess', data.message + ' Giriş yapabilirsiniz.');
            setTimeout(() => switchAuthTab('login'), 2000);
        } else showMsg('registerError', data.message || 'Kayıt başarısız.');
    } catch { showMsg('registerError', 'Sunucuya bağlanılamadı.'); }
}

// Giriş başarılı olunca ana paneli açar ve Admin/Analist rol yetkilerini uygular
function applySession() {
    if (!currentUser) return;
    const isAdmin = currentUser.rol === 'Admin';
    if ($('authOverlay')) $('authOverlay').style.display = 'none';
    if ($('wrapper')) $('wrapper').style.display = '';
    if ($('nav-admin')) $('nav-admin').style.display = isAdmin ? '' : 'none';
    renderUserWidget();
    if (!map) initApp();
}

// Sol menü altındaki kullanıcı bilgi kartını ve çıkış butonunu çizer
function renderUserWidget() {
    const el = $('userSidebarSection');
    if (!el || !currentUser) return;
    const isAdmin = currentUser.rol === 'Admin';
    const color = isAdmin ? '#ef4444' : '#0ea5e9';
    const initials = (currentUser.ad_soyad || currentUser.kullanici_adi).slice(0, 2).toUpperCase();
    el.innerHTML = `
        <div class="d-flex align-items-center gap-2 mb-2">
            <div class="user-avatar" style="background:${isAdmin ? '#ef4444' : '#0284c7'}; color:#fff;">${initials}</div>
            <div class="overflow-hidden">
                <div class="text-white fw-bold text-truncate" style="font-size:0.82rem; max-width:160px;">${currentUser.ad_soyad || currentUser.kullanici_adi}</div>
                <div style="font-size:0.72rem; color:${color}; font-weight:700;"><i class="fa-solid ${isAdmin ? 'fa-shield-halved' : 'fa-user-tie'} me-1"></i>${currentUser.rol}</div>
            </div>
        </div>
        <div style="font-size:0.72rem; color:#64748b; margin-bottom:10px;">
            <i class="fa-solid fa-location-dot me-1"></i>${currentUser.il_adi || 'Tüm Türkiye'}${currentUser.bolge && currentUser.bolge !== 'Genel' ? ' · ' + currentUser.bolge : ''}
        </div>
        <button class="btn btn-sm w-100 fw-bold" style="background:#1e293b; color:#94a3b8; font-size:0.75rem; border:1px solid #334155;" onclick="doLogout()">
            <i class="fa-solid fa-right-from-bracket me-1"></i> Çıkış Yap
        </button>`;
}

// Oturumu sonlandırıp giriş ekranına döner
function doLogout() { currentUser = null; sessionStorage.removeItem('kdsUser'); location.reload(); }

// =========================================================================
// 3. İSTASYON KURULUM TALEPLERİ VE ADMİN PANELİ
// =========================================================================

// İstasyon adedine göre DC soket sayısını otomatik hesaplar (1 İstasyon = 4 DC Soket)
function syncTalepDC() {
    const ist = Math.max(1, parseInt($('talepIstasyon')?.value) || 1);
    if ($('talepDC')) $('talepDC').value = ist * 4;
}

// Yeni istasyon talep penceresini (modal) açar; Analist yalnızca sorumlu olduğu il için talep açabilir
function openTalepModal() {
    if (!currentUser) return;
    const sel = $('talepIl');
    if (currentUser.rol !== 'Admin' && currentUser.il_id) {
        sel.innerHTML = `<option value="${currentUser.il_id}">${currentUser.il_adi} (Sorumlu İl)</option>`;
        sel.value = currentUser.il_id;
        sel.disabled = true;
    } else {
        sel.disabled = false;
        fillIlDropdown('talepIl', tumIller, '-- İl Seçin --');
    }
    if ($('talepIstasyon')) $('talepIstasyon').value = 1;
    syncTalepDC();
    $('talepSonuc').style.display = 'none';
    new bootstrap.Modal($('talepModal')).show();
}

// Kullanıcının girdiği istasyon kurulum talebini veritabanına kaydeder
async function submitTalep() {
    if (!currentUser) return;
    const ilId = $('talepIl').value;
    if (!ilId) return showMsg('talepSonuc', 'Lütfen bir il seçin.', 'alert alert-danger');
    try {
        const data = await sendJson('/api/talepler', {
            kullanici_id: currentUser.kullanici_id,
            il_id: parseInt(ilId),
            talep_istasyon_sayisi: parseInt($('talepIstasyon').value),
            talep_dc_soket: parseInt($('talepDC').value),
            oncelik_nedeni: $('talepNot').value.trim() || 'Kullanıcı tarafından KDS üzerinden iletilen istasyon ihtiyacı bildirimi.'
        });
        if (data.success) {
            showMsg('talepSonuc', data.message, 'alert alert-success');
            $('talepNot').value = '';
        } else showMsg('talepSonuc', data.message || 'Talep gönderilemedi.', 'alert alert-danger');
    } catch { showMsg('talepSonuc', 'Sunucuya bağlanılamadı.', 'alert alert-danger'); }
}

// Admin panelindeki KPI kartlarını, bekleyen talepleri ve kayıtlı kullanıcıları yükler
async function loadAdminPage() {
    if (!currentUser || currentUser.rol !== 'Admin') return;
    try {
        const [users, talepler] = await Promise.all([apiJson('/api/auth/users'), apiJson('/api/talepler')]);
        const talList = Array.isArray(talepler) ? talepler : [];
        setText('adminStatUsers', users.length);
        setText('adminStatAnalysts', users.filter(u => u.rol === 'Analist').length);
        setText('adminStatPending', talList.filter(t => t.durum === 'Beklemede').length);
        setText('adminStatApproved', talList.filter(t => t.durum === 'Onaylandı').length);

        const demandsBody = $('adminDemandsTable');
        if (demandsBody) {
            demandsBody.innerHTML = talList.length === 0
                ? '<tr><td colspan="11" class="text-center text-muted py-3">Henüz talep bulunmuyor.</td></tr>'
                : talList.map(t => {
                    const b = t.durum === 'Onaylandı' ? 'bg-success' : t.durum === 'Reddedildi' ? 'bg-danger' : 'bg-warning text-dark';
                    const not = t.oncelik_nedeni || '';
                    return `<tr>
                        <td><b>#${t.talep_id}</b></td>
                        <td><b>${t.ad_soyad || t.kullanici_adi}</b><br><small class="text-muted">@${t.kullanici_adi}</small></td>
                        <td><span class="badge bg-light text-dark border">${t.rol}</span></td>
                        <td><b>${t.il_adi}</b></td><td>${t.bolge || '—'}</td>
                        <td>${t.talep_istasyon_sayisi} İst.</td><td>${t.talep_dc_soket} DC</td>
                        <td style="max-width:200px; font-size:0.8rem;" title="${not}">${not.slice(0, 60)}${not.length > 60 ? '...' : ''}</td>
                        <td>${new Date(t.olusturma_tarihi).toLocaleDateString('tr-TR')}</td>
                        <td><span class="badge ${b}">${t.durum}</span></td>
                        <td class="text-end">${t.durum === 'Beklemede'
                            ? `<button class="btn btn-success btn-sm py-0 px-2 me-1 fw-bold" onclick="updateTalepDurum(${t.talep_id}, 'Onaylandı')">✓</button>
                               <button class="btn btn-danger btn-sm py-0 px-2 fw-bold" onclick="updateTalepDurum(${t.talep_id}, 'Reddedildi')">✗</button>`
                            : '<span class="text-muted small">—</span>'}</td>
                    </tr>`;
                }).join('');
        }

        const usersBody = $('adminUsersTable');
        if (usersBody) {
            usersBody.innerHTML = users.map(u => `<tr>
                <td>${u.kullanici_id}</td><td><b>${u.kullanici_adi}</b></td><td>${u.ad_soyad || '—'}</td>
                <td><span class="badge ${u.rol === 'Admin' ? 'bg-danger' : 'bg-info text-dark'}">${u.rol}</span></td>
                <td><i class="fa-solid fa-link text-primary me-1" style="font-size:0.75rem;"></i>${u.sorumlu_il || 'Genel (FK Yok)'}</td>
                <td>${u.bolge || '—'}</td>
                <td><span class="badge bg-light text-dark border">${u.toplam_talep} Talep</span></td>
                <td>${new Date(u.olusturulma_tarihi).toLocaleDateString('tr-TR')}</td>
                <td class="text-end">${u.kullanici_adi !== 'admin'
                    ? `<button class="btn btn-danger btn-sm py-0 px-2 fw-bold" onclick="deleteUser(${u.kullanici_id}, '${u.kullanici_adi}')"><i class="fa-solid fa-trash"></i></button>`
                    : '<span class="badge bg-secondary">Korumalı</span>'}</td>
            </tr>`).join('');
        }
    } catch (e) { console.error('Admin paneli yüklenemedi:', e); }
}

// Seçilen talebi Onaylandı veya Reddedildi olarak günceller
async function updateTalepDurum(talepId, durum) {
    try { await sendJson(`/api/talepler/${talepId}/durum`, { durum }, 'PATCH'); loadAdminPage(); } catch {}
}

// Admin yetkisiyle seçilen kullanıcıyı siler (ana admin korumalıdır)
async function deleteUser(userId, kullaniciAdi) {
    if (!confirm(`"${kullaniciAdi}" kullanıcısını silmek istediğinizden emin misiniz?`)) return;
    try {
        const data = await apiJson(`/api/auth/users/${userId}`, { method: 'DELETE' });
        if (data.success) loadAdminPage(); else alert(data.message);
    } catch {}
}

// =========================================================================
// 4. SAYFA GEÇİŞİ VE UYGULAMA BAŞLATMA
// =========================================================================

// Sol menüdeki sekmeler (Dashboard, Harita, KDS, Simülatör, Admin) arasında geçiş yapar
function showPage(pageId) {
    document.querySelectorAll('.kds-page').forEach(p => p.classList.remove('active-page'));
    document.querySelectorAll('#sidebar ul li').forEach(li => li.classList.remove('active'));
    $(`page-${pageId}`)?.classList.add('active-page');
    $(`nav-${pageId}`)?.classList.add('active');
    if (pageId === 'map' && map) setTimeout(() => { map.invalidateSize(); map.fitBounds(TURKEY_BOUNDS); }, 150);
    if (pageId === 'admin') loadAdminPage();
}

// Sayfa ilk açıldığında kayıt il listesini yükler, varsa mevcut oturumu geri getirir
document.addEventListener('DOMContentLoaded', async () => {
    try { fillIlDropdown('regIl', await apiJson('/api/iller')); } catch {}
    ['loginPass', 'loginUser'].forEach(id => $(id)?.addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); }));
    const saved = sessionStorage.getItem('kdsUser');
    if (saved) {
        try { currentUser = JSON.parse(saved); applySession(); }
        catch { sessionStorage.removeItem('kdsUser'); }
    }
});

// Giriş sonrası haritayı başlatır ve API'den tüm verileri eşzamanlı çeker
async function initApp() {
    map = L.map('map', { minZoom: 6, maxZoom: 18, maxBounds: TURKEY_BOUNDS, maxBoundsViscosity: 0.85 });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© DEU YBS KDS EV Charger | Harita: OSM' }).addTo(map);
    map.fitBounds(TURKEY_BOUNDS);
    markersLayer = L.layerGroup().addTo(map);

    try {
        const [illerRes, istRes, tavRes, paramRes] = await Promise.all([
            apiJson('/api/iller'), apiJson('/api/istasyonlar'), apiJson('/api/kds/tavsiyeler'),
            apiJson('/api/kds/parametreler').catch(() => [])
        ]);
        tumIller = Array.isArray(illerRes) ? illerRes : [];
        tumIstasyonlar = Array.isArray(istRes) ? istRes : [];
        tumKdsTavsiyeleri = Array.isArray(tavRes) ? tavRes : [];

        // Veritabanındaki varsayılan KDS parametrelerini sürgülere uygula
        if (Array.isArray(paramRes)) {
            const pG = paramRes.find(p => p.kod === 'EV_ARTIS_ORANI');
            const pR = paramRes.find(p => p.kod === 'HEDEF_ARAC_DC_ORANI');
            if (pG) kdsDefaultGrowth = parseFloat(pG.varsayilan_deger) || 50;
            if (pR) kdsDefaultTargetRatio = parseFloat(pR.varsayilan_deger) || 140;
        }
        if ($('sliderKdsGrowth')) $('sliderKdsGrowth').value = kdsDefaultGrowth;
        if ($('sliderKdsTargetRatio')) $('sliderKdsTargetRatio').value = kdsDefaultTargetRatio;

        filterDashboardByRegion('ALL');
        runLocationSimulator();
    } catch (err) { console.error('Veri yükleme hatası:', err); }
}

// =========================================================================
// 5. DASHBOARD METRİKLERİ, GRAFİKLER VE ÖZET RAPOR
// =========================================================================

// Bölgesel pasta grafiğinde DC Soket / EV Araç görünümünü değiştirir
function setChartMode(mode) {
    currentChartMode = mode;
    $('btnModeDC')?.classList.toggle('active', mode === 'dc');
    $('btnModeEV')?.classList.toggle('active', mode !== 'dc');
    filterDashboardByRegion(currentRegion);
}

// Dashboard'daki tüm kart, grafik, tablo ve haritayı seçilen bölgeye göre filtreler
function filterDashboardByRegion(region) {
    currentRegion = region || 'ALL';
    const isAll = !region || region === 'ALL';
    const target = isAll ? '' : cleanText(region);
    const byRegion = arr => isAll ? arr : arr.filter(x => cleanText(x.bolge) === target);

    const tav = byRegion(tumKdsTavsiyeleri), ist = byRegion(tumIstasyonlar), iller = byRegion(tumIller);
    renderKdsTables(tav);
    updateDashboardMetrics(ist, iller, tav);
    updateCharts(ist, iller, isAll, region);
    updateTrendChart(currentRegion);
    updateMapMarkers(ist);
    updateSummaryReport(region, tav, ist, iller);
}

// Ortak çok yıllı / karşılaştırmalı çizgi grafik çizici (Dashboard, Harita, KDS ve Simülatör için)
function drawMultiLineChart(canvasId, labels, datasets, unit) {
    const canvas = $(canvasId);
    if (!canvas) return;
    if (trendCharts[canvasId]) {
        trendCharts[canvasId].data.labels = labels;
        trendCharts[canvasId].data.datasets = datasets;
        trendCharts[canvasId].update();
        return;
    }
    trendCharts[canvasId] = new Chart(canvas.getContext('2d'), {
        type: 'line',
        data: { labels, datasets },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 10, font: { size: 11, weight: 'bold' } } },
                tooltip: { callbacks: { label: c => ` ${c.dataset.label}: ${fmt(c.parsed.y)} ${unit}` } }
            },
            scales: {
                y: { beginAtZero: true, ticks: { callback: v => fmt(v) }, grid: { color: '#f1f5f9' } },
                x: { grid: { display: false } }
            }
        }
    });
}

// 1) Dashboard: Yıllara Göre Aylık EV Şarj Talebi (2024-2026 Gerçekleşen + 2027 KDS Tahmini)
async function updateTrendChart(region) {
    if (!$('chartYillikTrend')) return;
    try {
        const res = await apiJson(`/api/kds/yillik-trend?bolge=${encodeURIComponent(region || 'ALL')}`);
        const baslik = (!region || region === 'ALL') ? 'Yıllara Göre Aylık EV Şarj Talebi ve 2027 Tahmini (Tüm Türkiye)' : `${region} - Yıllara Göre Aylık EV Şarj Talebi ve 2027 Tahmini`;
        setText('chartTrendTitle', baslik);
        setText('chartTrendBadge', `2024–2026 Gerçekleşen + 2027 (+%${res.artis_orani}) Tahmini`);
        drawMultiLineChart('chartYillikTrend', res.aylar, [
            { label: '2024', data: res.seriler[2024], borderColor: '#cbd5e1', backgroundColor: '#cbd5e1', borderWidth: 2, tension: 0.25, pointRadius: 3 },
            { label: '2025', data: res.seriler[2025], borderColor: '#64748b', backgroundColor: '#64748b', borderWidth: 2, tension: 0.25, pointRadius: 3 },
            { label: '2026', data: res.seriler[2026], borderColor: '#0f172a', backgroundColor: '#0f172a', borderWidth: 2.5, tension: 0.25, pointRadius: 3.5 },
            { label: '2027 Tahmini', data: res.seriler.tahmin_2027, borderColor: '#d97706', backgroundColor: '#d97706', borderWidth: 2.5, borderDash: [6, 4], tension: 0.25, pointRadius: 3.5 }
        ], 'EV Talebi');
    } catch (e) { console.error('Trend grafiği yüklenemedi:', e); }
}

// 2) Harita Sayfası: Yıllara Göre Aylık Şarj Enerji Tüketimi (MWh) ve 2027 Tahmini
function updateMapEnergyChart(istasyonlar) {
    if (!$('chartMapEnergyTrend')) return;
    const secilenDC = istasyonlar.reduce((s, i) => s + (parseInt(i.dc_soket_sayisi) || 0), 0);
    const toplamDC = tumIstasyonlar.reduce((s, i) => s + (parseInt(i.dc_soket_sayisi) || 0), 0) || 1;
    const bazAylikMWh = Math.max(50, Math.round((secilenDC / toplamDC) * 38000));
    const seri = yMult => SEZON_KATSAYI.map((s, idx) => Math.round(bazAylikMWh * yMult * (0.90 + ((idx + 1) / 12) * 0.20) * s));
    setText('chartMapEnergyBadge', `${istasyonlar.length} İstasyon · ${fmt(secilenDC)} DC Soket`);
    drawMultiLineChart('chartMapEnergyTrend', AYLAR, [
        { label: '2024', data: seri(0.54), borderColor: '#cbd5e1', backgroundColor: '#cbd5e1', borderWidth: 2, tension: 0.25, pointRadius: 3 },
        { label: '2025', data: seri(0.76), borderColor: '#64748b', backgroundColor: '#64748b', borderWidth: 2, tension: 0.25, pointRadius: 3 },
        { label: '2026', data: seri(1.00), borderColor: '#0f172a', backgroundColor: '#0f172a', borderWidth: 2.5, tension: 0.25, pointRadius: 3.5 },
        { label: '2027 Tahmini', data: seri(1 + kdsDefaultGrowth / 100), borderColor: '#d97706', backgroundColor: '#d97706', borderWidth: 2.5, borderDash: [6, 4], tension: 0.25, pointRadius: 3.5 }
    ], 'MWh');
}

// 3) KDS Karar Motoru: Yıllara Göre Aylık Araç / DC Soket Yoğunluğu ve 2027 Senaryosu
function updateKdsRatioChart(data) {
    if (!$('chartKdsRatioTrend') || !data?.length) return;
    const growthPct = parseFloat($('sliderKdsGrowth')?.value || kdsDefaultGrowth);
    const targetRatio = parseFloat($('sliderKdsTargetRatio')?.value || kdsDefaultTargetRatio);
    const topEV = data.reduce((s, d) => s + (d.ev_sayisi || 0), 0);
    const topDC = data.reduce((s, d) => s + (d.mevcut_dc || 0), 0) || 1;
    const bazOran = topEV / topDC;
    const seri = yMult => SEZON_KATSAYI.map(s => Math.round(bazOran * yMult * s));
    setText('chartKdsRatioBadge', `${data.length} İl · +%${growthPct} Artış · Hedef: ${targetRatio} Araç/DC`);
    drawMultiLineChart('chartKdsRatioTrend', AYLAR, [
        { label: '2024', data: seri(0.54), borderColor: '#cbd5e1', backgroundColor: '#cbd5e1', borderWidth: 2, tension: 0.25, pointRadius: 3 },
        { label: '2025', data: seri(0.76), borderColor: '#64748b', backgroundColor: '#64748b', borderWidth: 2, tension: 0.25, pointRadius: 3 },
        { label: '2026', data: seri(1.00), borderColor: '#0f172a', backgroundColor: '#0f172a', borderWidth: 2.5, tension: 0.25, pointRadius: 3.5 },
        { label: `2027 Riski (+%${growthPct})`, data: seri(1 + growthPct / 100), borderColor: '#ef4444', backgroundColor: '#ef4444', borderWidth: 2.5, borderDash: [6, 4], tension: 0.25, pointRadius: 3.5 },
        { label: `Hedef Standart (${targetRatio})`, data: Array(12).fill(targetRatio), borderColor: '#10b981', backgroundColor: '#10b981', borderWidth: 2, borderDash: [3, 3], pointRadius: 0 }
    ], 'Araç/DC');
}

// 4) Lokasyon Simülatörü: Yatırım Öncesi vs Yatırım Sonrası Aylık Araç / DC Yükü (2027)
function updateSimImpactChart(secilenler) {
    if (!$('chartSimImpactTrend') || !secilenler?.length) return;
    const topEV2026 = secilenler.reduce((s, l) => s + (l.ev_sayisi || 0), 0);
    const topEV2027 = secilenler.reduce((s, l) => s + (l.projected_ev || 0), 0);
    const mevcutDC = secilenler.reduce((s, l) => s + (l.mevcut_dc || 0), 0) || 1;
    const ekDC = secilenler.reduce((s, l) => s + (l.yeni_dc_soket || 0), 0);
    const yeniDC = mevcutDC + ekDC;
    const topIst = secilenler.reduce((s, l) => s + (l.yeni_istasyon_sayisi || 0), 0);
    setText('chartSimImpactBadge', `Seçilen ${secilenler.length} İl: +${topIst} İstasyon (+${ekDC} DC) Etkisi`);
    drawMultiLineChart('chartSimImpactTrend', AYLAR, [
        { label: '2026 Mevcut Yük', data: SEZON_KATSAYI.map(s => Math.round((topEV2026 / mevcutDC) * s)), borderColor: '#0f172a', backgroundColor: '#0f172a', borderWidth: 2, tension: 0.25, pointRadius: 3 },
        { label: '2027 Yatırım Yapılmazsa', data: SEZON_KATSAYI.map(s => Math.round((topEV2027 / mevcutDC) * s)), borderColor: '#ef4444', backgroundColor: '#ef4444', borderWidth: 2.5, borderDash: [6, 4], tension: 0.25, pointRadius: 3.5 },
        { label: `2027 Yeni İstasyonlarla (+${ekDC} DC)`, data: SEZON_KATSAYI.map(s => Math.round((topEV2027 / yeniDC) * s)), borderColor: '#10b981', backgroundColor: '#10b981', borderWidth: 2.5, tension: 0.25, pointRadius: 3.5 }
    ], 'Araç/DC');
}

// Üst 5'li KPI kartlarını ve KDS planlama özet bandını günceller
function updateDashboardMetrics(istasyonData, ilData, tavsiyeData) {
    const totalEV = ilData.reduce((s, il) => s + (parseInt(il.toplam_ev_sayisi) || 0), 0);
    const totalDC = istasyonData.reduce((s, ist) => s + (parseInt(ist.dc_soket_sayisi) || 0), 0);
    const ortOran = totalDC > 0 ? Math.round(totalEV / totalDC) : 0;
    const evTahmini = Math.round(totalEV * (1 + kdsDefaultGrowth / 100));
    const riskOrani = totalDC > 0 ? Math.round(evTahmini / totalDC) : 0;
    const toplamDC = tavsiyeData.reduce((s, t) => s + (t.onerilen_dc || 0), 0);

    setText('statEV', fmt(totalEV));
    setText('statOran', `${ortOran} Araç/DC`);
    setText('statIstasyon', istasyonData.length);
    setText('statDC', fmt(totalDC));
    setText('statKritik', `${tavsiyeData.filter(t => t.oncelik === 'Kritik').length} İL`);
    setText('dashGuncelEV', `${fmt(totalEV)} EV`);
    setText('dashGuncelOran', `Ortalama ~${ortOran} Araç / DC`);
    setText('dashTahminiEV', `${fmt(evTahmini)} EV`);
    setText('dashRiskOran', `Müdahalesiz ~${riskOrani} Araç / DC`);
    setText('dashGerekenDC', `+${fmt(toplamDC)} Yeni DC`);
}

// Dashboard'daki Bölgesel Dağılım (Doughnut) ve Operatör Pazar Payı (Bar) grafiklerini günceller
function updateCharts(istasyonData, ilData, isAll, regionName) {
    // 1. Bölgesel Dağılım Grafiği
    const mapSum = (arr, keyFn, valFn) => arr.reduce((m, x) => { const k = keyFn(x); m[k] = (m[k] || 0) + valFn(x); return m; }, {});
    let bolgeMap = {};
    if (currentChartMode === 'ev') {
        setText('chartBolgeTitle', isAll ? 'Bölgesel EV Araç Dağılımı' : `${regionName} - İl Bazlı EV Sayısı`);
        bolgeMap = isAll ? mapSum(tumIller, i => i.bolge || 'Diğer', i => parseInt(i.toplam_ev_sayisi) || 0)
                         : mapSum(ilData, i => i.il_adi, i => parseInt(i.toplam_ev_sayisi) || 0);
    } else {
        setText('chartBolgeTitle', isAll ? 'Bölgesel Soket Dağılımı' : `${regionName} - İl Bazlı DC Dağılımı`);
        bolgeMap = isAll ? mapSum(tumIstasyonlar, i => i.bolge || 'Diğer', i => parseInt(i.dc_soket_sayisi) || 0)
                         : mapSum(ilData, i => i.il_adi, i => parseInt(i.toplam_dc) || 0);
    }
    const bLabels = Object.keys(bolgeMap).length ? Object.keys(bolgeMap) : ['Veri Yok'];
    const bData = Object.keys(bolgeMap).length ? Object.values(bolgeMap) : [0];

    if (chartBolgeInstance) {
        chartBolgeInstance.data.labels = bLabels;
        chartBolgeInstance.data.datasets[0].data = bData;
        chartBolgeInstance.update();
    } else {
        chartBolgeInstance = new Chart($('chartBolge').getContext('2d'), {
            type: 'doughnut',
            data: { labels: bLabels, datasets: [{ data: bData, backgroundColor: ['#0284c7', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#64748b'] }] },
            options: { responsive: true, maintainAspectRatio: false }
        });
    }

    // 2. Operatör Pazar Payı Grafiği
    const opEntries = Object.entries(mapSum(istasyonData, i => i.operator || 'Diğer', i => parseInt(i.dc_soket_sayisi) || 0)).sort((a, b) => b[1] - a[1]);
    const opLabels = opEntries.length ? opEntries.map(e => e[0]) : ['İstasyon Yok'];
    const opData = opEntries.length ? opEntries.map(e => e[1]) : [0];
    const barColors = opLabels.map(op => BRAND_COLORS[op] || '#64748b');

    if (chartOperatorInstance) {
        chartOperatorInstance.data.labels = opLabels;
        chartOperatorInstance.data.datasets[0].data = opData;
        chartOperatorInstance.data.datasets[0].backgroundColor = barColors;
        chartOperatorInstance.update();
    } else {
        chartOperatorInstance = new Chart($('chartOperator').getContext('2d'), {
            type: 'bar',
            data: { labels: opLabels, datasets: [{ label: 'DC Soket Sayısı', data: opData, backgroundColor: barColors, borderRadius: 6 }] },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
        });
    }
}

// Dashboard sağ alttaki KDS Karar & Durum Raporu kartını doldurur
function updateSummaryReport(region, tavsiyeler, istasyonlar, ilData) {
    const reportEl = $('summaryReport');
    if (!reportEl) return;
    const totalEV = ilData.reduce((s, i) => s + (parseInt(i.toplam_ev_sayisi) || 0), 0);
    const totalDC = istasyonlar.reduce((s, i) => s + (parseInt(i.dc_soket_sayisi) || 0), 0);
    const oran = totalDC > 0 ? Math.round(totalEV / totalDC) : totalEV;
    const evTahmini = Math.round(totalEV * (1 + kdsDefaultGrowth / 100));
    const gerekenDC = tavsiyeler.reduce((s, t) => s + (t.onerilen_dc || 0), 0);
    const kritikCount = tavsiyeler.filter(t => t.oncelik === 'Kritik').length;
    const badge = oran > 250 ? '<span class="badge bg-danger">Yüksek Kritik Açık</span>' : oran > 150 ? '<span class="badge bg-warning text-dark">Kapasite Genişletilmeli</span>' : '<span class="badge bg-success">Dengeli Kapasite</span>';

    reportEl.innerHTML = `
        <div class="d-flex justify-content-between align-items-center mb-2"><span class="fw-bold text-dark">${!region || region === 'ALL' ? 'Tüm Türkiye Geneli' : region + ' Bölgesi'}</span>${badge}</div>
        <div class="d-flex justify-content-between py-1 border-bottom small"><span class="text-muted"><i class="fa-solid fa-car-side me-1 text-info"></i>Mevcut EV Filosu:</span><b class="text-info">${fmt(totalEV)} Araç (~${oran} Araç/DC)</b></div>
        <div class="d-flex justify-content-between py-1 border-bottom small"><span class="text-muted"><i class="fa-solid fa-chart-line me-1 text-warning"></i>Tahmini EV (+%${kdsDefaultGrowth}):</span><b>${fmt(evTahmini)} EV</b></div>
        <div class="d-flex justify-content-between py-1 border-bottom small"><span class="text-muted"><i class="fa-solid fa-bolt me-1 text-success"></i>Önerilen Ek DC İhtiyacı:</span><b class="text-success">+${fmt(gerekenDC)} DC Soket</b></div>
        <div class="mt-2 text-muted" style="font-size:0.82rem; line-height:1.4;">
            ${kritikCount > 0 ? `<b>${kritikCount} kritik il</b> başta olmak üzere, ideal denge (${kdsDefaultTargetRatio} araç/DC) için toplam <b>+${fmt(gerekenDC)} yeni DC soket</b> planlanmalıdır.` : 'Mevcut şarj altyapısı beklenen EV artışını karşılayacak kapasitededir.'}
        </div>`;
}

// =========================================================================
// 6. KDS KARAR MOTORU VE ETKİLEŞİMLİ PARAMETRE MODELİ
// =========================================================================

// Dashboard'daki ilk 5 kritik il tablosunu ve KDS detay tablosunu doldurur
function renderKdsTables(data) {
    const miniTbody = $('topKritikTable');
    if (miniTbody) {
        miniTbody.innerHTML = !data?.length
            ? '<tr><td colspan="5" class="text-center text-muted py-3">Bu bölgede kritik yatırım verisi bulunmuyor.</td></tr>'
            : data.slice(0, 5).map(item => `<tr>
                <td><b>${item.il_adi}</b></td>
                <td><span class="badge bg-light text-dark border">${item.bolge || 'Bilinmiyor'}</span></td>
                <td><b>${fmt(item.ev_sayisi)}</b></td><td>${item.mevcut_dc}</td>
                <td><span class="badge ${item.oncelik === 'Kritik' ? 'bg-danger' : 'bg-warning text-dark'}">${item.oncelik}</span></td>
            </tr>`).join('');
    }
    renderKdsDetailPage(data || []);
}

// Yönetici sürgüleri (EV Artış % ve Hedef Araç/DC) değiştikçe KDS modelini anlık yeniden hesaplar
function recalculateKdsModel() {
    const growthPct = parseFloat($('sliderKdsGrowth')?.value || 50);
    const targetRatio = parseFloat($('sliderKdsTargetRatio')?.value || 140);
    setText('valKdsGrowth', `+%${growthPct}`);
    setText('valKdsTargetRatio', `${targetRatio} Araç/DC`);
    setText('kdsStatHedefOran', `~${targetRatio} Araç/DC`);
    setText('kdsThTahminiEV', `Tahmini EV (+%${growthPct})`);

    const carpan = 1 + (growthPct / 100);
    tumKdsTavsiyeleri = tumKdsTavsiyeleri.map(item => {
        const ev = item.ev_sayisi || 0, dc = item.mevcut_dc || 0, oran = item.oran_raw || 0;
        const evTahmini = Math.round(ev * carpan);
        const riskRaw = dc > 0 ? Math.round(evTahmini / dc) : 9999;
        const onerilenDC = (dc === 0 && ev > 0) ? Math.max(4, Math.ceil(evTahmini / targetRatio))
                         : (riskRaw > targetRatio ? Math.max(0, Math.ceil(evTahmini / targetRatio) - dc) : 0);
        const oncelik = ((dc === 0 && ev > 0) || oran > 300 || riskRaw > 400) ? 'Kritik'
                      : (oran > 150 || riskRaw > 220) ? 'Öncelikli' : 'Dengeli';
        const gerekce = dc === 0 ? 'İlde hiç DC hızlı şarj noktası yok; ilk istasyon yatırımı yapılmalı.'
                      : oran > 300 ? `Yüksek talep yoğunluğu (${oran} araç/DC). +${onerilenDC} DC soket eklenmeli.`
                      : riskRaw > 220 ? `Tahmini oran ${riskRaw} araç/DC'ye çıkacak; +${onerilenDC} DC kapasite artırımı önerilir.`
                      : `Mevcut kapasite dengeli, +${onerilenDC} DC ile hedef standart korunur.`;

        return { ...item, ev_tahmini: evTahmini, risk_orani_raw: riskRaw, risk_orani: riskRaw === 9999 ? '∞' : `${riskRaw} Araç/DC`, onerilen_dc: onerilenDC, oncelik, gerekce };
    });
    renderKdsByFilter();
}

// KDS sürgülerini veritabanındaki varsayılan parametrelere sıfırlar
function resetKdsParams() {
    if ($('sliderKdsGrowth')) $('sliderKdsGrowth').value = kdsDefaultGrowth;
    if ($('sliderKdsTargetRatio')) $('sliderKdsTargetRatio').value = kdsDefaultTargetRatio;
    recalculateKdsModel();
}

// KDS Karar Motoru sayfasındaki KPI kartlarını ve il bazlı karar tablosunu çizer
function renderKdsDetailPage(data) {
    const tbody = $('kdsTableBody');
    if (!tbody) return;
    if (!data?.length) {
        tbody.innerHTML = '<tr><td colspan="11" class="text-center text-muted py-3">Bu filtre için kayıt bulunamadı.</td></tr>';
        return;
    }

    const maxRisk = data.reduce((m, d) => ((d.risk_orani_raw || 0) < 9999 && d.risk_orani_raw > m ? d.risk_orani_raw : m), 0);
    setText('kdsStatKritik', `${data.filter(d => d.oncelik === 'Kritik').length} İL`);
    setText('kdsStatDC', `+${fmt(data.reduce((s, d) => s + (d.onerilen_dc || 0), 0))} Soket`);
    setText('kdsStatEnYuksek', maxRisk > 0 ? `${maxRisk} Araç/DC` : '—');
    setText('kdsTableCount', `${data.length} İl Listeleniyor`);

    tbody.innerHTML = data.map((item, i) => {
        const r = item.risk_orani_raw || 0;
        const riskCls = r > 400 ? 'bg-danger' : r > 220 ? 'bg-warning text-dark' : 'bg-light text-dark border';
        const oncCls = item.oncelik === 'Kritik' ? 'bg-danger' : item.oncelik === 'Öncelikli' ? 'bg-warning text-dark' : 'bg-success';
        const trafoTxt = item.trafo_durumu === 'Sinirda' ? 'Sınırda' : (item.trafo_durumu || 'Uygun');
        const trafoCls = trafoTxt === 'Yetersiz' ? 'bg-danger' : trafoTxt === 'Sınırda' ? 'bg-warning text-dark' : 'bg-success bg-opacity-75';
        return `<tr>
            <td class="text-muted">${i + 1}</td><td><b>${item.il_adi}</b></td>
            <td><span class="badge bg-secondary">${item.bolge || '—'}</span></td>
            <td><b>${fmt(item.ev_sayisi)}</b></td><td><b class="text-info">${fmt(item.ev_tahmini)}</b></td>
            <td>${item.mevcut_dc} DC</td><td><span class="badge ${riskCls}">${item.risk_orani || '—'}</span></td>
            <td><b class="text-success">+${item.onerilen_dc} DC</b></td>
            <td><span class="badge ${trafoCls}">${trafoTxt}</span></td>
            <td><span class="badge ${oncCls}">${item.oncelik}</span></td>
            <td><small class="text-muted">${item.gerekce || ''}</small></td>
        </tr>`;
    }).join('');
    updateKdsRatioChart(data);
}

// KDS tablosunu Bölge ve Öncelik açılır listelerine göre filtreler
function renderKdsByFilter() {
    const reg = cleanText($('kdsRegionFilter')?.value || 'ALL');
    const pri = $('kdsPriorityFilter')?.value || 'ALL';
    const filtered = tumKdsTavsiyeleri.filter(d => (reg === 'all' || cleanText(d.bolge) === reg) && (pri === 'ALL' || d.oncelik === pri));
    renderKdsDetailPage(filtered);
}

// =========================================================================
// 7. TÜRKİYE CANLI HARİTA VE ISI HARİTASI (LEAFLET)
// =========================================================================

// İstasyon pinlerini, popup kartlarını ve açık ise ısı haritası katmanını çizer
function updateMapMarkers(istasyonlar) {
    if (!map || !markersLayer) return;
    markersLayer.clearLayers();
    const heatPoints = [];

    istasyonlar.forEach(ist => {
        if (!ist.lat || !ist.lng) return;
        const lat = parseFloat(ist.lat), lng = parseFloat(ist.lng);
        const dc = parseInt(ist.dc_soket_sayisi) || 4, traffic = parseInt(ist.trafik_yogunluk_skoru) || 7;
        heatPoints.push([lat, lng, Math.min(1.0, 0.65 + dc * 0.04 + traffic * 0.02)]);

        const isTesla = ist.operator === 'Tesla Supercharger';
        const [pinCls, pinIcon] = isTesla ? ['pin-tesla', 'fa-bolt-lightning'] : ['pin-musait', 'fa-plug'];
        const opBadge = isTesla ? '<span class="badge bg-danger"><i class="fa-solid fa-bolt me-1"></i>Tesla Supercharger (250kW)</span>' : `<span class="badge bg-primary">${ist.operator} (${ist.maks_guc_kw || 180}kW)</span>`;
        const perfRow = ist.ort_gunluk_kwh ? `<div class="d-flex justify-content-between mt-1"><span class="text-muted">Ort. Günlük Tüketim:</span><b>${fmt(ist.ort_gunluk_kwh)} kWh (${ist.ort_gunluk_sarj || 0} şarj)</b></div>` : '';

        const icon = L.divIcon({ className: 'custom-pin-container', html: `<div class="custom-pin ${pinCls}"><i class="fa-solid ${pinIcon}"></i></div>`, iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -14] });
        const popup = `
            <div style="min-width:215px; font-family:'Segoe UI', Tahoma, sans-serif;">
                <h6 class="fw-bold mb-1 text-dark" style="font-size:0.95rem;">${ist.istasyon_adi}</h6>
                <div class="mb-2">${opBadge}</div>
                <div class="small bg-light p-2 rounded border">
                    <div class="d-flex justify-content-between mb-1"><span class="text-muted">Konum:</span><b>${ist.il_adi} (${ist.bolge || 'Diğer'})</b></div>
                    <div class="d-flex justify-content-between mb-1"><span class="text-muted">Soket Kapasitesi:</span><b>${ist.dc_soket_sayisi} DC / ${ist.ac_soket_sayisi || 0} AC</b></div>
                    <div class="d-flex justify-content-between"><span class="text-muted">Trafo Kapasitesi:</span><b>${ist.trafo_kapasite_kwa || 400} kVA</b></div>
                    ${perfRow}
                </div>
            </div>`;
        L.marker([lat, lng], { icon }).bindPopup(popup).addTo(markersLayer);
    });

    if (typeof L.heatLayer === 'function') {
        if (heatLayer) { map.removeLayer(heatLayer); heatLayer = null; }
        if (isHeatmapActive) {
            heatLayer = L.heatLayer(heatPoints, {
                radius: 42, blur: 26, minOpacity: 0.55, maxZoom: 9,
                gradient: { 0.15: '#0284c7', 0.35: '#06b6d4', 0.55: '#10b981', 0.75: '#facc15', 0.90: '#f97316', 1.00: '#ef4444' }
            }).addTo(map);
        }
    }
    setText('mapCounterBadge', `${istasyonlar.length} İstasyon Gösteriliyor`);
    updateMapEnergyChart(istasyonlar);
}

// Harita üzerindeki arama kutusu ve operatör filtresini canlı uygular
function filterMapLive() {
    const q = cleanText($('mapSearchInput')?.value);
    const reg = cleanText($('mapRegionFilter')?.value || 'ALL');
    const op = $('mapOperatorFilter')?.value || 'ALL';

    const list = tumIstasyonlar.filter(ist => {
        if (q && !(cleanText(ist.istasyon_adi).includes(q) || cleanText(ist.il_adi).includes(q) || cleanText(ist.operator).includes(q))) return false;
        if (reg !== 'all' && cleanText(ist.bolge) !== reg) return false;
        if (op !== 'ALL' && ist.operator !== op) return false;
        return true;
    });
    updateMapMarkers(list);
    if (list.length === 1) {
        map.flyTo([parseFloat(list[0].lat), parseFloat(list[0].lng)], 11, { duration: 1.2 });
    } else if (reg !== 'all' && list.length > 1) {
        map.fitBounds(L.latLngBounds(list.map(i => [parseFloat(i.lat), parseFloat(i.lng)])), { padding: [30, 30] });
    }
}

// Isı haritası katmanını açıp kapatır (açıkken pinleri gizler)
function toggleHeatmap() {
    isHeatmapActive = !isHeatmapActive;
    const btn = $('btnToggleHeat');
    if (btn) {
        btn.classList.toggle('btn-danger', isHeatmapActive);
        btn.classList.toggle('text-white', isHeatmapActive);
        btn.classList.toggle('btn-outline-danger', !isHeatmapActive);
        isHeatmapActive ? map.removeLayer(markersLayer) : map.addLayer(markersLayer);
    }
    filterMapLive();
}

// Harita filtrelerini temizler ve kamerayı tüm Türkiye'ye odaklar
function resetMapView() {
    if ($('mapSearchInput')) $('mapSearchInput').value = '';
    if ($('mapRegionFilter')) $('mapRegionFilter').value = 'ALL';
    if ($('mapOperatorFilter')) $('mapOperatorFilter').value = 'ALL';
    map.fitBounds(TURKEY_BOUNDS);
    filterMapLive();
}

// Simülatördeki 'Harita' butonuna tıklanınca harita sekmesine geçip ilgili ili arar
function flyToProvince(ilAdi) {
    showPage('map');
    if ($('mapSearchInput')) $('mapSearchInput').value = ilAdi;
    filterMapLive();
}

// =========================================================================
// 8. LOKASYON SİMÜLATÖRÜ (NEREYE ŞARJ İSTASYONU KURMALIYIZ?)
// =========================================================================

// Seçilen stratejideki aday illere hedef istasyon adedini ağırlıklarına göre dengeli dağıtır
function dagitAgirlikli(adaylar, toplamIstasyon, agirlikFn, gerekceFn) {
    if (!adaylar?.length) return [];
    const limit = Math.min(adaylar.length, Math.max(5, Math.min(12, Math.round(4 + toplamIstasyon * 0.25))));
    const secilen = adaylar.slice(0, limit).map(il => ({
        ...il, agirlik: Math.pow(Math.max(10, agirlikFn(il)), 0.65),
        yeni_istasyon_sayisi: 0, yeni_dc_soket: 0, durumNotu: gerekceFn(il)
    }));

    let kalan = toplamIstasyon;
    for (let i = 0; i < secilen.length && kalan > 0; i++, kalan--) secilen[i].yeni_istasyon_sayisi += 1;
    while (kalan-- > 0) {
        let best = 0, bestVal = -1;
        secilen.forEach((il, i) => { const v = il.agirlik / (il.yeni_istasyon_sayisi + 1); if (v > bestVal) { bestVal = v; best = i; } });
        secilen[best].yeni_istasyon_sayisi += 1;
    }
    secilen.forEach(il => { il.yeni_dc_soket = il.yeni_istasyon_sayisi * 4; });
    return secilen.filter(il => il.yeni_istasyon_sayisi > 0).sort((a, b) => b.yeni_istasyon_sayisi - a.yeni_istasyon_sayisi);
}

// Seçilen strateji ve hedef istasyon sayısına göre en uygun illeri hesaplar ve listeler
function runLocationSimulator() {
    const target = parseInt($('sliderTargetStations')?.value || 10);
    const strategy = $('simStrategy')?.value || 'dengeli';
    setText('valTargetStations', `${target} İstasyon`);
    if ($('simResultSummaryBadge')) $('simResultSummaryBadge').innerHTML = `<i class="fa-solid fa-check text-success me-1"></i>${target} İstasyon Dağıtılıyor`;
    if (!tumIller.length) return;

    const iller = tumIller.map(il => {
        const ev = parseInt(il.toplam_ev_sayisi) || 0, projected_ev = Math.round(ev * 1.50);
        const ilIst = tumIstasyonlar.filter(ist => ist.il_id === il.il_id);
        const mevcut_dc = ilIst.reduce((s, ist) => s + (parseInt(ist.dc_soket_sayisi) || 0), 0);
        const projected_oran = mevcut_dc > 0 ? Math.round(projected_ev / mevcut_dc) : (projected_ev > 0 ? 9999 : 0);
        const isTransit = TRANSIT_ILLER.some(t => cleanText(t) === cleanText(il.il_adi));
        return { il_id: il.il_id, il_adi: il.il_adi, bolge: il.bolge || 'Diğer', ev_sayisi: ev, projected_ev, mevcut_dc, istasyon_sayisi: ilIst.length, projected_oran, isTransit };
    });

    let secilenler = [];
    if (strategy === 'sarj_colu') {
        const aday = iller.filter(i => i.istasyon_sayisi <= 2).sort((a, b) => (a.istasyon_sayisi - b.istasyon_sayisi) || (a.mevcut_dc - b.mevcut_dc) || (b.projected_ev - a.projected_ev));
        secilenler = dagitAgirlikli(aday, target, i => (i.istasyon_sayisi === 1 ? 250 : 120) + i.projected_ev * 0.25 + i.projected_oran * 0.5, i => `Mevcut: Yalnızca ${i.istasyon_sayisi} istasyon (${i.mevcut_dc} DC). Altyapı açığı giderilmeli.`);
    } else if (strategy === 'transit') {
        const aday = iller.filter(i => i.isTransit).sort((a, b) => b.projected_oran - a.projected_oran);
        secilenler = dagitAgirlikli(aday, target, i => Math.max(200, i.projected_oran) + i.projected_ev * 0.05, () => 'Ana otoyol kavşağı · Kesintisiz transit koridor desteği.');
    } else if (strategy === 'metropol') {
        const aday = iller.filter(i => i.ev_sayisi >= 1500).sort((a, b) => (b.projected_ev * 0.7 + b.projected_oran * 30) - (a.projected_ev * 0.7 + a.projected_oran * 30));
        secilenler = dagitAgirlikli(aday, target, i => i.projected_ev * 0.8 + i.projected_oran * 40, i => `${fmt(i.projected_ev)} tahmini EV ve ${i.projected_oran} araç/DC yükü.`);
    } else {
        const score = i => (i.projected_oran > 250 ? i.projected_oran * 2 : i.projected_oran) + (i.isTransit ? 300 : 0) + (i.istasyon_sayisi <= 1 ? 250 : 0) + i.projected_ev * 0.03;
        const aday = [...iller].sort((a, b) => score(b) - score(a));
        secilenler = dagitAgirlikli(aday, target, i => (i.projected_oran > 250 ? i.projected_oran * 1.5 : i.projected_oran) + i.projected_ev * 0.04 + (i.isTransit ? 200 : 0), () => '');
    }

    setText('simBadgeResultCount', `${secilenler.length} İl Kapsandı`);
    const listEl = $('simLocationsList');
    if (listEl) {
        listEl.innerHTML = secilenler.map((loc, idx) => {
            const cls = loc.yeni_istasyon_sayisi >= 4 ? 'bg-primary' : loc.yeni_istasyon_sayisi >= 2 ? 'bg-info text-dark' : 'bg-success';
            return `<div class="card p-2 mb-2 border shadow-sm" style="border-left:4px solid #0284c7 !important;">
                <div class="d-flex justify-content-between align-items-center">
                    <div>
                        <span class="badge bg-secondary me-1">#${idx + 1}</span>
                        <b class="text-dark me-1" style="font-size:0.95rem;">${loc.il_adi}</b>
                        <span class="badge bg-light text-dark border me-1 small">${loc.bolge}</span>
                        <span class="badge ${cls} small fw-bold">+${loc.yeni_istasyon_sayisi} İstasyon (+${loc.yeni_dc_soket} DC)</span>
                    </div>
                    <button class="btn btn-sm btn-outline-primary py-0 px-2 fw-bold" onclick="flyToProvince('${loc.il_adi}')" style="font-size:0.75rem;"><i class="fa-solid fa-map-location-dot me-1"></i>Harita</button>
                </div>
                <div class="small text-muted mt-1 d-flex justify-content-between align-items-center flex-wrap">
                    ${loc.durumNotu ? `<span><i class="fa-solid fa-circle-info text-primary me-1"></i>${loc.durumNotu}</span>` : ''}
                    <span class="fw-bold text-dark">Kapasite: ${loc.mevcut_dc} DC → <span class="text-success">${loc.mevcut_dc + loc.yeni_dc_soket} DC</span> <small class="text-muted">(Tahmini EV: ${fmt(loc.projected_ev)})</small></span>
                </div>
            </div>`;
        }).join('');
    }
    updateSimpleSimChart(secilenler);
    updateSimImpactChart(secilenler);
}

// Lokasyon Simülatörü sağ tarafındaki yatay çubuk grafiği çizer
function updateSimpleSimChart(lokasyonlar) {
    const ctx = $('chartSimComparison');
    if (!ctx) return;
    if (chartSimInstance) { chartSimInstance.destroy(); chartSimInstance = null; }
    if (!lokasyonlar?.length) return;

    const labels = lokasyonlar.map(l => l.il_adi), dataVals = lokasyonlar.map(l => l.yeni_istasyon_sayisi);
    const bgColors = dataVals.map(v => v >= 4 ? '#0284c7' : v >= 2 ? '#0ea5e9' : '#38bdf8');
    chartSimInstance = new Chart(ctx, {
        type: 'bar',
        data: { labels, datasets: [{ label: 'Yeni İstasyon Sayısı', data: dataVals, backgroundColor: bgColors, borderRadius: 6, barThickness: Math.max(14, Math.min(26, Math.floor(320 / labels.length))) }] },
        options: {
            responsive: true, maintainAspectRatio: false, indexAxis: 'y', animation: { duration: 300 },
            plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ` +${c.parsed.x} Yeni İstasyon (+${c.parsed.x * 4} DC Soket)` } } },
            scales: { x: { beginAtZero: true, suggestedMax: Math.max(...dataVals, 1) + 1, ticks: { precision: 0, font: { size: 11, weight: 'bold' } }, title: { display: true, text: 'Önerilen İstasyon Adedi', font: { size: 11 } } }, y: { ticks: { font: { size: 11, weight: 'bold' } } } }
        }
    });
}

// Simülatörü varsayılan değerlere (10 İstasyon, Dengeli) sıfırlar
function resetSimulator() {
    if ($('sliderTargetStations')) $('sliderTargetStations').value = 10;
    if ($('simStrategy')) $('simStrategy').value = 'dengeli';
    runLocationSimulator();
}
