/**
 * AGRIGIS SUPPLY DISTRIBUTION MODULE
 * (Phân hệ Cấp Phát Vật Tư Nông Nghiệp & Đối Chiếu Thực Xuất Kho)
 * - Quản lý theo từng Đợt / Mô hình cấp phát (chọn phạm vi từ 85 xứ đồng trong CSDL)
 * - Tự động lấy danh sách thửa/hộ từ AgriData.getPlots() theo các xứ đồng đã chọn
 * - Tính định mức vật tư động theo Sào Trung Bộ (500m²): SL = (định_mức / 500) * diện_tích_m2
 * - Bảng đối chiếu Thực xuất kho, Chênh lệch, Tổng tiền định mức/thực xuất, Bình quân thực tế/sào
 * - 2 góc nhìn: Theo từng thửa (đúng mẫu Excel ký nhận) & Gộp theo Hộ sản xuất (phát nhanh tại điểm tập kết)
 * - Tích đã nhận 1 chạm, In bảng ký nhận A4 ngang, In phiếu cá nhân, Gửi tin Zalo, Xuất Excel CSV UTF-8 BOM
 */

const AgriSupplies = {
  activeCampaignId: null,
  viewMode: 'plots', // 'plots' | 'farmers'
  reconcileExpanded: true,
  filteredRows: [],
  filteredFarmerGroups: [],
  selectedFarmerForSlip: null,
  lastCopiedZaloText: '',
  pickerSelectedZones: [],

  init() {
    const campaigns = AgriData.getSupplyCampaigns();
    if (campaigns.length > 0 && !this.activeCampaignId) {
      this.activeCampaignId = campaigns[0].id;
    }
    this.bindEvents();
    this.render();
  },

  bindEvents() {
    const searchInput = document.getElementById('supplies-search');
    if (searchInput && !searchInput.dataset.bound) {
      searchInput.dataset.bound = '1';
      let timer = null;
      searchInput.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => this.applyFiltersAndRenderTable(), 220);
      });
    }
  },

  // ---------------------------------------------------------------------------
  // HELPERS
  // ---------------------------------------------------------------------------
  escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  fmtNum(val, decimals = 0) {
    const n = Number(val);
    if (!isFinite(n)) return '0';
    return n.toLocaleString('vi-VN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  },

  fmtMoney(val) {
    const n = Math.round(Number(val) || 0);
    return n.toLocaleString('vi-VN') + ' đ';
  },

  canEdit() {
    return window.AgriAuth ? AgriAuth.canEdit('supplies') : true;
  },

  canAdmin() {
    return window.AgriAuth ? AgriAuth.canAdmin('supplies') : true;
  },

  getActiveCampaign() {
    const campaigns = AgriData.getSupplyCampaigns();
    if (!campaigns.length) {
      this.activeCampaignId = null;
      return null;
    }
    let found = campaigns.find(c => c.id === this.activeCampaignId);
    if (!found) {
      found = campaigns[0];
      this.activeCampaignId = found.id;
    }
    return found;
  },

  getCampaignPlots(campaign) {
    if (!campaign || !Array.isArray(campaign.zones) || campaign.zones.length === 0) return [];
    const zoneSet = new Set(campaign.zones.map(z => String(z || '').trim()));
    const plots = AgriData.getPlots() || [];
    const matched = plots.filter(p => zoneSet.has(String(p.xu_dong || '').trim()));

    // Sort by zone order in campaign, then by original stt/id
    const zoneOrder = new Map();
    campaign.zones.forEach((z, i) => zoneOrder.set(String(z || '').trim(), i));

    return matched.sort((a, b) => {
      const za = zoneOrder.has(String(a.xu_dong || '').trim()) ? zoneOrder.get(String(a.xu_dong || '').trim()) : 9999;
      const zb = zoneOrder.has(String(b.xu_dong || '').trim()) ? zoneOrder.get(String(b.xu_dong || '').trim()) : 9999;
      if (za !== zb) return za - zb;
      return (Number(a.stt) || Number(a.id) || 0) - (Number(b.stt) || Number(b.id) || 0);
    });
  },

  getPlotDistribution(campaign, plotId) {
    if (!campaign || !campaign.distributions) return { status: 'pending' };
    return campaign.distributions[String(plotId)] || { status: 'pending' };
  },

  getActiveItems(campaign) {
    if (!campaign || !Array.isArray(campaign.items)) return [];
    return campaign.items.filter(it => it.is_active);
  },

  selectCampaign(campaignId) {
    this.activeCampaignId = campaignId;
    const zoneFilter = document.getElementById('supplies-zone-filter');
    if (zoneFilter) zoneFilter.value = '';
    this.render();
  },

  switchViewMode(mode) {
    this.viewMode = mode === 'farmers' ? 'farmers' : 'plots';
    document.getElementById('btn-supply-view-plots')?.classList.toggle('active', this.viewMode === 'plots');
    document.getElementById('btn-supply-view-farmers')?.classList.toggle('active', this.viewMode === 'farmers');
    this.applyFiltersAndRenderTable();
  },

  toggleReconcileSection() {
    this.reconcileExpanded = !this.reconcileExpanded;
    const body = document.getElementById('supply-reconcile-body');
    const icon = document.getElementById('supply-reconcile-chevron');
    if (body) body.style.display = this.reconcileExpanded ? 'block' : 'none';
    if (icon) icon.setAttribute('data-lucide', this.reconcileExpanded ? 'chevron-up' : 'chevron-down');
    if (window.lucide) lucide.createIcons();
  },

  resetFilters() {
    const searchEl = document.getElementById('supplies-search');
    const zoneEl = document.getElementById('supplies-zone-filter');
    const statusEl = document.getElementById('supplies-status-filter');
    if (searchEl) searchEl.value = '';
    if (zoneEl) zoneEl.value = '';
    if (statusEl) statusEl.value = '';
    this.applyFiltersAndRenderTable();
  },

  // ---------------------------------------------------------------------------
  // MAIN RENDER PIPELINE
  // ---------------------------------------------------------------------------
  render() {
    const campaign = this.getActiveCampaign();
    this.renderCampaignBar();
    this.renderActionButtonsVisibility();

    if (!campaign) {
      const itemsGrid = document.getElementById('supply-items-grid');
      if (itemsGrid) itemsGrid.innerHTML = '<div style="grid-column:1/-1; text-align:center; padding:1.25rem; color:var(--text-muted);">Chưa có đợt cấp phát vật tư nào. Bấm <strong>"Tạo Đợt Mới"</strong> để bắt đầu.</div>';
      const reconcileWrap = document.getElementById('supply-reconcile-body');
      if (reconcileWrap) reconcileWrap.innerHTML = '';
      const tbody = document.getElementById('supplies-tbody');
      if (tbody) tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:2rem; color:var(--text-muted);">Chưa có dữ liệu đợt cấp phát.</td></tr>';
      const tfoot = document.getElementById('supplies-tfoot');
      if (tfoot) tfoot.innerHTML = '';
      this.updateStats([]);
      return;
    }

    this.renderCampaignMetaBanner(campaign);
    this.renderSupplyItemsGrid(campaign);
    this.populateZoneFilter(campaign);
    this.applyFiltersAndRenderTable();
    if (window.lucide) lucide.createIcons();
  },

  renderActionButtonsVisibility() {
    const canAdmin = this.canAdmin();
    const canEdit = this.canEdit();

    const setDisp = (id, show) => {
      const el = document.getElementById(id);
      if (el) el.style.display = show ? 'inline-flex' : 'none';
    };

    setDisp('btn-add-supply-campaign', canAdmin);
    setDisp('btn-edit-supply-campaign', canAdmin);
    setDisp('btn-duplicate-supply-campaign', canAdmin);
    setDisp('btn-delete-supply-campaign', canAdmin);
    setDisp('btn-add-supply-item', canAdmin);
    setDisp('btn-mark-all-received', canEdit);
  },

  renderCampaignBar() {
    const bar = document.getElementById('supply-campaign-bar');
    if (!bar) return;

    const campaigns = AgriData.getSupplyCampaigns();
    if (!campaigns.length) {
      bar.innerHTML = '<span style="font-size:0.84rem; color:var(--text-muted);">Chưa có đợt cấp phát nào.</span>';
      return;
    }

    bar.innerHTML = campaigns.map(c => {
      const isActive = c.id === this.activeCampaignId;
      const plots = this.getCampaignPlots(c);
      const areaHa = plots.reduce((s, p) => s + (parseFloat(p.tong_dt) || 0), 0) / 10000;
      const receivedCount = plots.filter(p => this.getPlotDistribution(c, p.id).status === 'received').length;
      const pct = plots.length > 0 ? Math.round((receivedCount / plots.length) * 100) : 0;

      return `
        <button type="button" class="supply-campaign-pill ${isActive ? 'active' : ''}" onclick="AgriSupplies.selectCampaign('${this.escapeHtml(c.id)}')">
          <div class="supply-pill-title">${this.escapeHtml(c.name)}</div>
          <div class="supply-pill-meta">
            <span><i data-lucide="calendar" style="width:11px;height:11px;"></i> ${this.escapeHtml(c.season || '')}</span>
            <span>• ${plots.length} thửa (${areaHa.toFixed(2)} ha)</span>
            <span>• ${pct}% đã phát</span>
          </div>
        </button>
      `;
    }).join('');
  },

  renderCampaignMetaBanner(campaign) {
    const titleEl = document.getElementById('supply-active-campaign-title');
    const metaEl = document.getElementById('supply-active-campaign-meta');
    if (titleEl) {
      titleEl.textContent = campaign.name;
    }
    if (metaEl) {
      const zoneCount = (campaign.zones || []).length;
      const zonePreview = (campaign.zones || []).slice(0, 5).join(', ') + (zoneCount > 5 ? ` và ${zoneCount - 5} xứ đồng khác` : '');
      metaEl.innerHTML = `Vụ: <strong>${this.escapeHtml(campaign.season || '-')}</strong> • Địa điểm: <strong>${this.escapeHtml(campaign.location || '-')}</strong> • Phạm vi: <strong>${zoneCount} xứ đồng</strong> (${this.escapeHtml(zonePreview || 'Chưa chọn')})`;
    }
  },

  renderSupplyItemsGrid(campaign) {
    const container = document.getElementById('supply-items-grid');
    if (!container) return;

    const items = campaign.items || [];
    const canAdmin = this.canAdmin();

    if (!items.length) {
      container.innerHTML = '<p style="grid-column:1/-1; color:var(--text-muted); text-align:center; padding:1rem;">Đợt này chưa có vật tư nào. Bấm <strong>"Thêm Vật Tư"</strong> để cấu hình định mức.</p>';
      return;
    }

    container.innerHTML = items.map(it => {
      const dec = Number(it.decimals) === 1 ? 1 : 0;
      const hasActual = it.actual_issued !== null && it.actual_issued !== undefined && it.actual_issued !== '';
      return `
        <div class="service-card-item ${it.is_active ? '' : 'inactive'}">
          <div class="service-card-top">
            <div>
              <div class="service-card-name">${this.escapeHtml(it.name)}</div>
              <div class="service-card-desc">
                Định mức: <strong>${this.fmtNum(it.rate_per_sao, dec)} ${this.escapeHtml(it.unit || 'kg')}/sào</strong> (500 m²)
                ${hasActual ? `• Thực xuất: <strong>${this.fmtNum(it.actual_issued, dec)} ${this.escapeHtml(it.unit || 'kg')}</strong>` : ''}
              </div>
            </div>
            ${canAdmin ? `
              <div style="display:flex; gap:4px; align-items:center;">
                <button class="btn btn-outline btn-sm" style="padding:3px 6px;" onclick="AgriSupplies.openItemModal('${this.escapeHtml(it.id)}')" title="Sửa định mức / đơn giá">
                  <i data-lucide="edit-2" style="width:12px;height:12px;"></i>
                </button>
                <button class="btn btn-outline btn-sm" style="padding:3px 6px; color:#ef4444;" onclick="AgriSupplies.deleteItem('${this.escapeHtml(it.id)}')" title="Xóa vật tư">
                  <i data-lucide="trash-2" style="width:12px;height:12px;"></i>
                </button>
              </div>
            ` : ''}
          </div>
          <div class="service-card-price-row">
            <div>
              <div class="service-price-val">${this.fmtMoney(it.unit_price)}<small style="font-weight:600; font-size:0.75rem;">/${this.escapeHtml(it.unit || 'kg')}</small></div>
              <small style="color:var(--text-muted); font-size:0.7rem;">Làm tròn: ${dec === 1 ? '1 số lẻ (0.1)' : 'Số nguyên (1)'}</small>
            </div>
            <div>
              ${canAdmin ? `
                <button class="btn btn-sm ${it.is_active ? 'btn-emerald' : 'btn-outline'}" style="font-size:0.72rem; padding:4px 8px;" onclick="AgriSupplies.toggleItem('${this.escapeHtml(it.id)}')">
                  <i data-lucide="${it.is_active ? 'check-circle' : 'pause-circle'}" style="width:12px;height:12px;"></i>
                  ${it.is_active ? 'Đang cấp' : 'Tạm ẩn'}
                </button>
              ` : `
                <span class="badge ${it.is_active ? 'badge-emerald' : ''}" style="font-size:0.72rem;">${it.is_active ? 'Đang cấp' : 'Tạm ẩn'}</span>
              `}
            </div>
          </div>
        </div>
      `;
    }).join('');
  },

  populateZoneFilter(campaign) {
    const select = document.getElementById('supplies-zone-filter');
    if (!select) return;
    const prev = select.value;
    const zones = campaign.zones || [];
    select.innerHTML = '<option value="">Tất cả Xứ đồng trong đợt (' + zones.length + ')</option>' +
      zones.map(z => `<option value="${this.escapeHtml(z)}">${this.escapeHtml(z)}</option>`).join('');
    if (prev && zones.includes(prev)) select.value = prev;
  },

  // ---------------------------------------------------------------------------
  // FILTERING, STATS & RECONCILIATION
  // ---------------------------------------------------------------------------
  applyFiltersAndRenderTable() {
    const campaign = this.getActiveCampaign();
    if (!campaign) return;

    const allPlots = this.getCampaignPlots(campaign);
    const activeItems = this.getActiveItems(campaign);

    const q = (document.getElementById('supplies-search')?.value || '').toLowerCase().trim();
    const zoneFilter = document.getElementById('supplies-zone-filter')?.value || '';
    const statusFilter = document.getElementById('supplies-status-filter')?.value || '';

    // Always compute reconciliation & KPIs on the full campaign or filtered?
    // Reconciliation uses full campaign (to compare against warehouse actual issued), KPIs reflect current filtered scope
    this.renderReconcileTable(campaign, allPlots, activeItems);

    this.filteredRows = allPlots.filter(p => {
      if (zoneFilter && String(p.xu_dong || '').trim() !== zoneFilter) return false;
      const dist = this.getPlotDistribution(campaign, p.id);
      const isRec = dist.status === 'received';
      if (statusFilter === 'received' && !isRec) return false;
      if (statusFilter === 'pending' && isRec) return false;
      if (q) {
        const hit = (
          (p.chu_ruong && p.chu_ruong.toLowerCase().includes(q)) ||
          (p.ho_sx && p.ho_sx.toLowerCase().includes(q)) ||
          (p.xu_dong && p.xu_dong.toLowerCase().includes(q)) ||
          (p.dien_thoai && p.dien_thoai.toLowerCase().includes(q)) ||
          (p.dia_chi && p.dia_chi.toLowerCase().includes(q))
        );
        if (!hit) return false;
      }
      return true;
    });

    // Build farmer groups from filteredRows
    const map = new Map();
    this.filteredRows.forEach(p => {
      const fName = String(p.ho_sx || p.chu_ruong || 'Chưa rõ').trim();
      if (!map.has(fName)) {
        map.set(fName, {
          farmer_name: fName,
          dia_chi: p.dia_chi || '',
          dien_thoai: p.dien_thoai || '',
          plots: [],
          zones: [],
          total_area: 0,
          received_plots: 0,
          totals_by_item: {},
          total_amount: 0
        });
      }
      const g = map.get(fName);
      g.plots.push(p);
      if (p.xu_dong && !g.zones.includes(p.xu_dong)) g.zones.push(p.xu_dong);
      if (!g.dien_thoai && p.dien_thoai) g.dien_thoai = p.dien_thoai;
      if (!g.dia_chi && p.dia_chi) g.dia_chi = p.dia_chi;
      const area = parseFloat(p.tong_dt) || 0;
      g.total_area += area;
      if (this.getPlotDistribution(campaign, p.id).status === 'received') g.received_plots++;

      const calc = AgriData.calculateSupplyRow(area, activeItems);
      calc.breakdown.forEach(b => {
        if (!g.totals_by_item[b.id]) g.totals_by_item[b.id] = 0;
        g.totals_by_item[b.id] += b.qty_exact;
      });
      g.total_amount += calc.total_amount;
    });
    this.filteredFarmerGroups = Array.from(map.values()).sort((a, b) => a.farmer_name.localeCompare(b.farmer_name, 'vi'));

    this.updateStats(this.filteredRows, campaign, activeItems);
    this.renderTable(campaign, activeItems);
    if (window.lucide) lucide.createIcons();
  },

  updateStats(rows, campaign, activeItems) {
    const countEl = document.getElementById('supply-kpi-count');
    const areaEl = document.getElementById('supply-kpi-area');
    const moneyEl = document.getElementById('supply-kpi-money');
    const progressEl = document.getElementById('supply-kpi-progress');

    if (!campaign || !rows || rows.length === 0) {
      if (countEl) countEl.textContent = '0 thửa / 0 hộ';
      if (areaEl) areaEl.textContent = '0 m² (0 sào)';
      if (moneyEl) moneyEl.textContent = '0 đ';
      if (progressEl) progressEl.textContent = '0 / 0 thửa (0%)';
      return;
    }

    const totalArea = rows.reduce((s, p) => s + (parseFloat(p.tong_dt) || 0), 0);
    const totalSao = totalArea / 500;
    const uniqueFarmers = new Set(rows.map(p => String(p.ho_sx || p.chu_ruong || '').trim())).size;
    let totalMoney = 0;
    let receivedCount = 0;
    rows.forEach(p => {
      totalMoney += AgriData.calculateSupplyRow(p.tong_dt, activeItems).total_amount;
      if (this.getPlotDistribution(campaign, p.id).status === 'received') receivedCount++;
    });
    const pct = rows.length > 0 ? Math.round((receivedCount / rows.length) * 100) : 0;

    if (countEl) countEl.textContent = `${rows.length} thửa / ${uniqueFarmers} hộ`;
    if (areaEl) areaEl.textContent = `${this.fmtNum(totalArea, 0)} m² (${this.fmtNum(totalSao, 1)} sào)`;
    if (moneyEl) moneyEl.textContent = this.fmtMoney(totalMoney);
    if (progressEl) progressEl.textContent = `${receivedCount} / ${rows.length} thửa (${pct}%)`;
  },

  renderReconcileTable(campaign, allPlots, activeItems) {
    const body = document.getElementById('supply-reconcile-body');
    if (!body) return;

    if (!activeItems.length) {
      body.innerHTML = '<div style="font-size:0.84rem; color:var(--text-muted); padding:8px;">Chưa có vật tư đang áp dụng để đối chiếu.</div>';
      return;
    }

    const totalArea = allPlots.reduce((s, p) => s + (parseFloat(p.tong_dt) || 0), 0);
    const totalSao = totalArea / 500;
    const canEdit = this.canEdit();

    const normTotals = {};
    const normMoney = {};
    activeItems.forEach(it => { normTotals[it.id] = 0; normMoney[it.id] = 0; });

    allPlots.forEach(p => {
      const calc = AgriData.calculateSupplyRow(p.tong_dt, activeItems);
      calc.breakdown.forEach(b => {
        normTotals[b.id] += b.qty_exact;
        normMoney[b.id] += b.amount;
      });
    });

    let grandNormMoney = 0;
    let grandActualMoney = 0;
    let hasAnyActual = false;

    const cols = activeItems.map(it => {
      const dec = Number(it.decimals) === 1 ? 1 : 0;
      const nQty = normTotals[it.id] || 0;
      const nMoney = normMoney[it.id] || 0;
      grandNormMoney += nMoney;

      const hasAct = it.actual_issued !== null && it.actual_issued !== undefined && it.actual_issued !== '';
      const actQty = hasAct ? Number(it.actual_issued) : null;
      const actMoney = hasAct ? Math.round(actQty * (parseFloat(it.unit_price) || 0)) : null;
      const diffQty = hasAct ? (actQty - nQty) : null;
      const avgPerSao = (hasAct && totalSao > 0) ? (actQty / totalSao) : null;

      if (hasAct) {
        hasAnyActual = true;
        grandActualMoney += actMoney;
      }

      return { it, dec, nQty, nMoney, hasAct, actQty, actMoney, diffQty, avgPerSao };
    });

    body.innerHTML = `
      <div class="table-responsive" style="margin-top:4px;">
        <table class="data-table supply-reconcile-table">
          <thead>
            <tr>
              <th style="min-width:190px;">Chỉ Tiêu Đối Chiếu</th>
              <th class="num-cell" style="min-width:110px;">Quy mô (sào)</th>
              ${cols.map(c => `
                <th class="num-cell" style="min-width:125px;">
                  ${this.escapeHtml(c.it.name)}
                  <small style="display:block; color:var(--text-muted); font-weight:normal;">(${this.fmtNum(c.it.rate_per_sao, c.dec)} ${this.escapeHtml(c.it.unit)}/sào)</small>
                </th>
              `).join('')}
              <th class="num-cell" style="min-width:135px; color:var(--primary);">TỔNG CỘNG</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>1. Tổng định mức (${allPlots.length} thửa)</strong></td>
              <td class="num-cell"><strong>${this.fmtNum(totalSao, 1)} sào</strong></td>
              ${cols.map(c => `<td class="num-cell"><strong>${this.fmtNum(c.nQty, c.dec)}</strong> ${this.escapeHtml(c.it.unit)}</td>`).join('')}
              <td class="num-cell" style="color:var(--text-muted);">-</td>
            </tr>
            <tr>
              <td>2. Đơn giá vật tư</td>
              <td class="num-cell" style="color:var(--text-muted);">-</td>
              ${cols.map(c => `<td class="num-cell">${this.fmtMoney(c.it.unit_price)}</td>`).join('')}
              <td class="num-cell" style="color:var(--text-muted);">-</td>
            </tr>
            <tr>
              <td><strong>3. Tổng tiền định mức</strong></td>
              <td class="num-cell" style="color:var(--text-muted);">-</td>
              ${cols.map(c => `<td class="num-cell">${this.fmtMoney(c.nMoney)}</td>`).join('')}
              <td class="num-cell"><strong style="color:var(--primary);">${this.fmtMoney(grandNormMoney)}</strong></td>
            </tr>
            <tr style="background: rgba(5, 150, 105, 0.05);">
              <td><strong>4. Thực xuất kho (nhập trực tiếp)</strong></td>
              <td class="num-cell" style="color:var(--text-muted);">${this.fmtNum(totalArea, 0)} m²</td>
              ${cols.map(c => `
                <td class="num-cell">
                  ${canEdit ? `
                    <input type="number" step="any" min="0" class="supply-actual-input"
                           value="${c.hasAct ? c.actQty : ''}"
                           placeholder="Nhập SL..."
                           onchange="AgriSupplies.onActualIssuedChange('${this.escapeHtml(c.it.id)}', this.value)">
                  ` : `<strong>${c.hasAct ? this.fmtNum(c.actQty, c.dec) + ' ' + this.escapeHtml(c.it.unit) : '-'}</strong>`}
                </td>
              `).join('')}
              <td class="num-cell" style="font-size:0.75rem; color:var(--text-muted);">${hasAnyActual ? 'Đã nhập kho' : 'Chưa nhập'}</td>
            </tr>
            <tr>
              <td><strong>5. Tổng tiền thực xuất</strong></td>
              <td class="num-cell" style="color:var(--text-muted);">-</td>
              ${cols.map(c => `<td class="num-cell"><strong>${c.hasAct ? this.fmtMoney(c.actMoney) : '-'}</strong></td>`).join('')}
              <td class="num-cell"><strong style="color:#2563eb;">${hasAnyActual ? this.fmtMoney(grandActualMoney) : '-'}</strong></td>
            </tr>
            <tr>
              <td>6. Chênh lệch (Thực xuất - ĐM)</td>
              <td class="num-cell" style="color:var(--text-muted);">-</td>
              ${cols.map(c => {
                if (!c.hasAct) return '<td class="num-cell">-</td>';
                const cls = c.diffQty > 0 ? 'color:#d97706;' : (c.diffQty < 0 ? 'color:#dc2626;' : 'color:#059669;');
                const sign = c.diffQty > 0 ? '+' : '';
                return `<td class="num-cell" style="font-weight:700; ${cls}">${sign}${this.fmtNum(c.diffQty, c.dec)} ${this.escapeHtml(c.it.unit)}</td>`;
              }).join('')}
              <td class="num-cell" style="font-weight:700;">${hasAnyActual ? `${(grandActualMoney - grandNormMoney) > 0 ? '+' : ''}${this.fmtMoney(grandActualMoney - grandNormMoney)}` : '-'}</td>
            </tr>
            <tr>
              <td>7. Bình quân thực tế / sào</td>
              <td class="num-cell" style="color:var(--text-muted);">500 m²/sào</td>
              ${cols.map(c => `<td class="num-cell">${c.avgPerSao !== null ? `<strong>${this.fmtNum(c.avgPerSao, 2)}</strong> ${this.escapeHtml(c.it.unit)}/sào` : '-'}</td>`).join('')}
              <td class="num-cell" style="color:var(--text-muted);">-</td>
            </tr>
          </tbody>
        </table>
      </div>
    `;
  },

  // ---------------------------------------------------------------------------
  // MAIN DATA TABLE (PLOTS VIEW & FARMERS VIEW)
  // ---------------------------------------------------------------------------
  renderTable(campaign, activeItems) {
    const thead = document.getElementById('supplies-thead');
    const tbody = document.getElementById('supplies-tbody');
    const tfoot = document.getElementById('supplies-tfoot');
    if (!thead || !tbody || !tfoot) return;

    const canEdit = this.canEdit();

    if (this.viewMode === 'plots') {
      thead.innerHTML = `
        <tr>
          <th width="45" class="center-cell">STT</th>
          <th style="min-width:140px;">Chủ đất</th>
          <th style="min-width:150px;">Hộ sản xuất</th>
          <th style="min-width:105px;">Xứ đồng / Lô</th>
          <th class="num-cell" style="min-width:95px;">Diện tích (m²)</th>
          ${activeItems.map(it => `
            <th class="num-cell" style="min-width:105px;">
              ${this.escapeHtml(it.name)}
              <small style="display:block; font-size:0.68rem; color:var(--text-muted); font-weight:normal;">${this.fmtNum(it.rate_per_sao, Number(it.decimals) === 1 ? 1 : 0)} ${this.escapeHtml(it.unit)}/sào</small>
            </th>
          `).join('')}
          <th class="num-cell" style="min-width:115px; color:var(--primary);">Thành tiền</th>
          <th class="center-cell" style="min-width:115px;">Ký nhận</th>
          <th width="105" class="center-cell">Thao tác</th>
        </tr>
      `;

      if (this.filteredRows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${8 + activeItems.length}" style="text-align:center; padding:2rem; color:var(--text-muted);">Không có thửa ruộng nào phù hợp với bộ lọc hiện tại.</td></tr>`;
        tfoot.innerHTML = '';
        return;
      }

      let sumArea = 0;
      let sumMoney = 0;
      const sumByItem = {};
      activeItems.forEach(it => { sumByItem[it.id] = 0; });

      tbody.innerHTML = this.filteredRows.map((p, idx) => {
        const area = parseFloat(p.tong_dt) || 0;
        const calc = AgriData.calculateSupplyRow(area, activeItems);
        const dist = this.getPlotDistribution(campaign, p.id);
        const isRec = dist.status === 'received';
        const fName = String(p.ho_sx || p.chu_ruong || 'Chưa rõ').trim();
        const encodedFarmer = encodeURIComponent(fName);

        sumArea += area;
        sumMoney += calc.total_amount;
        calc.breakdown.forEach(b => { sumByItem[b.id] += b.qty_exact; });

        return `
          <tr>
            <td class="center-cell">${idx + 1}</td>
            <td>${this.escapeHtml(p.chu_ruong || '-')}</td>
            <td>
              <strong style="color:var(--text-main); cursor:pointer;" onclick="AgriSupplies.previewFarmerSlip(decodeURIComponent('${encodedFarmer}'))" title="Xem phiếu cấp phát của hộ">${this.escapeHtml(fName)}</strong>
              ${p.dia_chi ? `<small style="display:block; color:var(--text-muted); font-size:0.7rem;">${this.escapeHtml(p.dia_chi)}${p.dien_thoai ? ' • ' + this.escapeHtml(p.dien_thoai) : ''}</small>` : ''}
            </td>
            <td><span class="badge badge-blue">${this.escapeHtml(p.xu_dong || '-')}</span></td>
            <td class="num-cell"><strong>${this.fmtNum(area, 0)}</strong></td>
            ${calc.breakdown.map(b => `<td class="num-cell">${this.fmtNum(b.qty_display, b.decimals)}</td>`).join('')}
            <td class="num-cell"><strong>${this.fmtMoney(calc.total_amount)}</strong></td>
            <td class="center-cell">
              ${canEdit ? `
                <button type="button" class="btn btn-sm ${isRec ? 'badge-received' : 'badge-pending'}" style="padding:4px 8px; font-size:0.72rem; cursor:pointer;" onclick="AgriSupplies.togglePlotDistribution('${this.escapeHtml(String(p.id))}')">
                  <i data-lucide="${isRec ? 'check-circle' : 'clock'}" style="width:11px;height:11px;"></i>
                  ${isRec ? 'Đã nhận' : 'Chưa nhận'}
                </button>
              ` : `
                <span class="badge ${isRec ? 'badge-received' : 'badge-pending'}">${isRec ? 'Đã nhận' : 'Chưa nhận'}</span>
              `}
            </td>
            <td class="center-cell">
              <div style="display:flex; gap:4px; justify-content:center;">
                <button class="btn btn-outline btn-sm" style="padding:4px 6px;" onclick="AgriSupplies.previewFarmerSlip(decodeURIComponent('${encodedFarmer}'))" title="In phiếu cấp phát hộ">
                  <i data-lucide="printer" style="width:12px;height:12px;"></i>
                </button>
                <button class="btn btn-sm" style="background:#0068FF; color:#fff; padding:4px 6px;" onclick="AgriSupplies.openZaloPreview(decodeURIComponent('${encodedFarmer}'))" title="Gửi Zalo định mức">
                  <i data-lucide="message-circle" style="width:12px;height:12px;"></i>
                </button>
              </div>
            </td>
          </tr>
        `;
      }).join('');

      tfoot.innerHTML = `
        <tr class="supply-total-row">
          <td colspan="4" class="center-cell"><strong>CỘNG (${this.filteredRows.length} thửa)</strong></td>
          <td class="num-cell"><strong>${this.fmtNum(sumArea, 0)}</strong></td>
          ${activeItems.map(it => `<td class="num-cell"><strong>${this.fmtNum(sumByItem[it.id] || 0, Number(it.decimals) === 1 ? 1 : 0)}</strong></td>`).join('')}
          <td class="num-cell"><strong style="color:var(--primary);">${this.fmtMoney(sumMoney)}</strong></td>
          <td colspan="2"></td>
        </tr>
      `;
    } else {
      // FARMERS GROUPED VIEW
      thead.innerHTML = `
        <tr>
          <th width="45" class="center-cell">STT</th>
          <th style="min-width:170px;">Hộ sản xuất</th>
          <th style="min-width:140px;">Số thửa & Xứ đồng</th>
          <th class="num-cell" style="min-width:110px;">Tổng DT (m² / sào)</th>
          ${activeItems.map(it => `
            <th class="num-cell" style="min-width:105px;">
              ${this.escapeHtml(it.name)}
              <small style="display:block; font-size:0.68rem; color:var(--text-muted); font-weight:normal;">(${this.escapeHtml(it.unit)})</small>
            </th>
          `).join('')}
          <th class="num-cell" style="min-width:120px; color:var(--primary);">Tổng tiền</th>
          <th class="center-cell" style="min-width:130px;">Tiến độ nhận</th>
          <th width="130" class="center-cell">Thao tác</th>
        </tr>
      `;

      if (this.filteredFarmerGroups.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${7 + activeItems.length}" style="text-align:center; padding:2rem; color:var(--text-muted);">Không có hộ sản xuất nào phù hợp.</td></tr>`;
        tfoot.innerHTML = '';
        return;
      }

      let sumArea = 0;
      let sumMoney = 0;
      const sumByItem = {};
      activeItems.forEach(it => { sumByItem[it.id] = 0; });

      tbody.innerHTML = this.filteredFarmerGroups.map((g, idx) => {
        const allReceived = g.received_plots === g.plots.length && g.plots.length > 0;
        const partial = g.received_plots > 0 && g.received_plots < g.plots.length;
        const encodedFarmer = encodeURIComponent(g.farmer_name);

        sumArea += g.total_area;
        sumMoney += g.total_amount;
        activeItems.forEach(it => { sumByItem[it.id] += (g.totals_by_item[it.id] || 0); });

        return `
          <tr>
            <td class="center-cell">${idx + 1}</td>
            <td>
              <strong style="color:var(--text-main); cursor:pointer;" onclick="AgriSupplies.previewFarmerSlip(decodeURIComponent('${encodedFarmer}'))">${this.escapeHtml(g.farmer_name)}</strong>
              <small style="display:block; color:var(--text-muted); font-size:0.7rem;">
                ${this.escapeHtml(g.dia_chi || 'Chưa rõ tổ')}
                ${g.dien_thoai ? ` • <a href="tel:${this.escapeHtml(g.dien_thoai)}" style="color:var(--accent); text-decoration:none;">${this.escapeHtml(g.dien_thoai)}</a>` : ''}
              </small>
            </td>
            <td>
              <strong>${g.plots.length} thửa</strong>
              <small style="display:block; color:var(--text-muted); font-size:0.72rem;">${this.escapeHtml(g.zones.join(', '))}</small>
            </td>
            <td class="num-cell">
              <strong>${this.fmtNum(g.total_area, 0)}</strong>
              <small style="display:block; color:var(--text-muted); font-size:0.7rem;">${this.fmtNum(g.total_area / 500, 2)} sào</small>
            </td>
            ${activeItems.map(it => {
              const dec = Number(it.decimals) === 1 ? 1 : 0;
              return `<td class="num-cell"><strong>${this.fmtNum(g.totals_by_item[it.id] || 0, dec)}</strong></td>`;
            }).join('')}
            <td class="num-cell"><strong style="color:var(--primary);">${this.fmtMoney(g.total_amount)}</strong></td>
            <td class="center-cell">
              ${canEdit ? `
                <button type="button" class="btn btn-sm ${allReceived ? 'badge-received' : (partial ? 'badge-amber' : 'badge-pending')}" style="padding:4px 8px; font-size:0.72rem; cursor:pointer;" onclick="AgriSupplies.toggleFarmerDistribution(decodeURIComponent('${encodedFarmer}'))" title="Bấm để đánh dấu phát đủ / hoàn tác cả hộ">
                  <i data-lucide="${allReceived ? 'check-circle' : 'clock'}" style="width:11px;height:11px;"></i>
                  ${allReceived ? `Đã đủ (${g.received_plots}/${g.plots.length})` : (partial ? `Một phần (${g.received_plots}/${g.plots.length})` : `Chưa nhận (${g.received_plots}/${g.plots.length})`)}
                </button>
              ` : `
                <span class="badge ${allReceived ? 'badge-received' : 'badge-pending'}">${g.received_plots}/${g.plots.length} thửa</span>
              `}
            </td>
            <td class="center-cell">
              <div style="display:flex; gap:4px; justify-content:center;">
                <button class="btn btn-outline btn-sm" style="padding:4px 7px;" onclick="AgriSupplies.previewFarmerSlip(decodeURIComponent('${encodedFarmer}'))" title="Xem & In phiếu cấp phát">
                  <i data-lucide="printer" style="width:12px;height:12px;"></i> Phiếu
                </button>
                <button class="btn btn-sm" style="background:#0068FF; color:#fff; padding:4px 7px;" onclick="AgriSupplies.openZaloPreview(decodeURIComponent('${encodedFarmer}'))" title="Copy & gửi Zalo">
                  <i data-lucide="message-circle" style="width:12px;height:12px;"></i>
                </button>
              </div>
            </td>
          </tr>
        `;
      }).join('');

      tfoot.innerHTML = `
        <tr class="supply-total-row">
          <td colspan="3" class="center-cell"><strong>CỘNG (${this.filteredFarmerGroups.length} hộ / ${this.filteredRows.length} thửa)</strong></td>
          <td class="num-cell"><strong>${this.fmtNum(sumArea, 0)} m²</strong></td>
          ${activeItems.map(it => `<td class="num-cell"><strong>${this.fmtNum(sumByItem[it.id] || 0, Number(it.decimals) === 1 ? 1 : 0)}</strong></td>`).join('')}
          <td class="num-cell"><strong style="color:var(--primary);">${this.fmtMoney(sumMoney)}</strong></td>
          <td colspan="2"></td>
        </tr>
      `;
    }
  },

  // ---------------------------------------------------------------------------
  // DISTRIBUTION TOGGLES
  // ---------------------------------------------------------------------------
  togglePlotDistribution(plotId) {
    if (!this.canEdit()) {
      alert('Bạn không có quyền đánh dấu cấp phát vật tư!');
      return;
    }
    const campaign = this.getActiveCampaign();
    if (!campaign) return;

    const current = this.getPlotDistribution(campaign, plotId);
    const nextStatus = current.status === 'received' ? 'pending' : 'received';
    const officer = (window.AgriAuth && AgriAuth.currentUser) ? AgriAuth.currentUser.fullname : 'Cán bộ cấp phát';
    const plot = this.getCampaignPlots(campaign).find(p => String(p.id) === String(plotId));

    AgriData.setSupplyDistribution(campaign.id, [plotId], nextStatus, {
      officer_name: officer,
      receiver_name: plot ? (plot.ho_sx || plot.chu_ruong || '') : ''
    });

    if (window.AgriAuth) {
      AgriAuth.logActivity('CẤP PHÁT VẬT TƯ', `${nextStatus === 'received' ? 'Đánh dấu đã nhận' : 'Hoàn tác chưa nhận'} thửa #${plotId} (${plot?.ho_sx || ''} - ${plot?.xu_dong || ''}) trong đợt "${campaign.name}"`);
    }
    this.renderCampaignBar();
    this.applyFiltersAndRenderTable();
  },

  toggleFarmerDistribution(farmerName) {
    if (!this.canEdit()) {
      alert('Bạn không có quyền đánh dấu cấp phát vật tư!');
      return;
    }
    const campaign = this.getActiveCampaign();
    if (!campaign) return;

    const group = this.filteredFarmerGroups.find(g => g.farmer_name === farmerName);
    if (!group || !group.plots.length) return;

    const allReceived = group.received_plots === group.plots.length;
    const nextStatus = allReceived ? 'pending' : 'received';
    const officer = (window.AgriAuth && AgriAuth.currentUser) ? AgriAuth.currentUser.fullname : 'Cán bộ cấp phát';
    const ids = group.plots.map(p => String(p.id));

    AgriData.setSupplyDistribution(campaign.id, ids, nextStatus, {
      officer_name: officer,
      receiver_name: farmerName
    });

    if (window.AgriAuth) {
      AgriAuth.logActivity('CẤP PHÁT VẬT TƯ', `${nextStatus === 'received' ? 'Phát đủ' : 'Hoàn tác'} ${ids.length} thửa của hộ "${farmerName}" trong đợt "${campaign.name}"`);
    }
    this.renderCampaignBar();
    this.applyFiltersAndRenderTable();
  },

  markAllFilteredReceived() {
    if (!this.canEdit()) {
      alert('Bạn không có quyền chốt cấp phát vật tư!');
      return;
    }
    const campaign = this.getActiveCampaign();
    if (!campaign || !this.filteredRows.length) return;

    const pendingIds = this.filteredRows
      .filter(p => this.getPlotDistribution(campaign, p.id).status !== 'received')
      .map(p => String(p.id));

    if (!pendingIds.length) {
      alert('Tất cả các thửa đang hiển thị đều đã được đánh dấu Đã nhận!');
      return;
    }
    if (!confirm(`Đánh dấu ĐÃ NHẬN vật tư cho ${pendingIds.length} thửa ruộng đang lọc?`)) return;

    const officer = (window.AgriAuth && AgriAuth.currentUser) ? AgriAuth.currentUser.fullname : 'Cán bộ cấp phát';
    AgriData.setSupplyDistribution(campaign.id, pendingIds, 'received', { officer_name: officer });
    if (window.AgriAuth) {
      AgriAuth.logActivity('CẤP PHÁT VẬT TƯ', `Chốt đã nhận hàng loạt ${pendingIds.length} thửa trong đợt "${campaign.name}"`);
    }
    this.renderCampaignBar();
    this.applyFiltersAndRenderTable();
  },

  onActualIssuedChange(itemId, value) {
    if (!this.canEdit()) return;
    const campaign = this.getActiveCampaign();
    if (!campaign) return;
    AgriData.updateSupplyActualIssued(campaign.id, itemId, value);
    this.renderSupplyItemsGrid(campaign);
    this.renderReconcileTable(campaign, this.getCampaignPlots(campaign), this.getActiveItems(campaign));
    if (window.AgriSync) {
      AgriSync.showLiveToast('Đã cập nhật số lượng thực xuất kho!');
    }
  },

  // ---------------------------------------------------------------------------
  // CAMPAIGN CRUD MODAL
  // ---------------------------------------------------------------------------
  openCampaignModal(campaignId = null) {
    if (!this.canAdmin()) {
      alert('Chỉ Quản trị viên / Kế toán mới có quyền tạo hoặc sửa đợt cấp phát!');
      return;
    }
    const isEdit = Boolean(campaignId);
    const camp = isEdit ? AgriData.getSupplyCampaign(campaignId) : null;

    document.getElementById('modal-supply-camp-title').textContent = isEdit ? `Sửa Đợt Cấp Phát: ${camp.name}` : 'Tạo Đợt Cấp Phát Vật Tư Mới';
    document.getElementById('supply-camp-id').value = camp ? camp.id : '';
    document.getElementById('supply-camp-name').value = camp ? camp.name : '';
    document.getElementById('supply-camp-season').value = camp ? camp.season : 'Đông Xuân 2026-2027';
    document.getElementById('supply-camp-location').value = camp ? camp.location : 'An Trạch';
    document.getElementById('supply-camp-signer-left').value = camp ? camp.signer_left : 'ĐẠI DIỆN BND THÔN AN TRẠCH';
    document.getElementById('supply-camp-signer-right').value = camp ? camp.signer_right : 'ĐẠI DIỆN HTX HÒA TIẾN 2';

    const searchBox = document.getElementById('supply-zone-picker-search');
    if (searchBox) searchBox.value = '';

    this.pickerSelectedZones = camp && Array.isArray(camp.zones) ? [...camp.zones] : [];
    this.renderZonePicker('');

    const modal = document.getElementById('modal-supply-campaign');
    if (modal) modal.classList.add('open');
    if (window.lucide) lucide.createIcons();
  },

  openEditActiveCampaign() {
    const camp = this.getActiveCampaign();
    if (camp) this.openCampaignModal(camp.id);
  },

  closeCampaignModal() {
    document.getElementById('modal-supply-campaign')?.classList.remove('open');
  },

  renderZonePicker(filterText = '') {
    const grid = document.getElementById('supply-zone-picker-grid');
    const summaryEl = document.getElementById('supply-zone-picker-summary');
    if (!grid) return;

    const allZones = AgriData.getZones() || [];
    const q = filterText.toLowerCase().trim();
    const visible = allZones
      .filter(z => !q || String(z.name || '').toLowerCase().includes(q))
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'vi'));

    const selectedSet = new Set(this.pickerSelectedZones);

    grid.innerHTML = visible.map(z => {
      const name = String(z.name || '').trim();
      const checked = selectedSet.has(name);
      const encoded = encodeURIComponent(name);
      return `
        <label class="supply-zone-chip ${checked ? 'selected' : ''}">
          <input type="checkbox" ${checked ? 'checked' : ''} onchange="AgriSupplies.togglePickerZone(decodeURIComponent('${encoded}'), this.checked)">
          <span class="supply-zone-chip-name">${this.escapeHtml(name)}</span>
          <small>${z.so_thua || 0} thửa • ${z.dt_ha || 0} ha</small>
        </label>
      `;
    }).join('');

    if (summaryEl) {
      const chosenZones = allZones.filter(z => selectedSet.has(String(z.name || '').trim()));
      const totalPlots = chosenZones.reduce((s, z) => s + (z.so_thua || 0), 0);
      const totalHa = chosenZones.reduce((s, z) => s + (parseFloat(z.dt_ha) || 0), 0);
      summaryEl.textContent = `Đã chọn: ${this.pickerSelectedZones.length} xứ đồng (${totalPlots} thửa • ${totalHa.toFixed(2)} ha)`;
    }
  },

  filterZonePicker() {
    const q = document.getElementById('supply-zone-picker-search')?.value || '';
    this.renderZonePicker(q);
  },

  togglePickerZone(zoneName, isChecked) {
    const name = String(zoneName || '').trim();
    const set = new Set(this.pickerSelectedZones);
    if (isChecked) set.add(name);
    else set.delete(name);
    this.pickerSelectedZones = Array.from(set);
    this.filterZonePicker();
  },

  selectAllPickerZones(checked) {
    const q = (document.getElementById('supply-zone-picker-search')?.value || '').toLowerCase().trim();
    const allZones = AgriData.getZones() || [];
    const targetZones = allZones
      .filter(z => !q || String(z.name || '').toLowerCase().includes(q))
      .map(z => String(z.name || '').trim());

    const set = new Set(this.pickerSelectedZones);
    targetZones.forEach(name => {
      if (checked) set.add(name);
      else set.delete(name);
    });
    this.pickerSelectedZones = Array.from(set);
    this.renderZonePicker(q);
  },

  saveCampaignModal() {
    const id = document.getElementById('supply-camp-id').value.trim();
    const name = document.getElementById('supply-camp-name').value.trim();
    const season = document.getElementById('supply-camp-season').value.trim();
    const location = document.getElementById('supply-camp-location').value.trim();
    const signerLeft = document.getElementById('supply-camp-signer-left').value.trim();
    const signerRight = document.getElementById('supply-camp-signer-right').value.trim();

    if (!name) {
      alert('Vui lòng nhập Tên đợt / mô hình cấp phát!');
      return;
    }
    if (this.pickerSelectedZones.length === 0) {
      alert('Vui lòng chọn ít nhất 1 xứ đồng thuộc phạm vi cấp phát!');
      return;
    }

    const payload = {
      name,
      season: season || 'Đông Xuân 2026-2027',
      location: location || 'An Trạch',
      zones: [...this.pickerSelectedZones],
      signer_left: signerLeft || 'ĐẠI DIỆN BND THÔN',
      signer_right: signerRight || 'ĐẠI DIỆN HTX HÒA TIẾN 2'
    };

    if (id) {
      AgriData.updateSupplyCampaign(id, payload);
      this.activeCampaignId = id;
      if (window.AgriAuth) AgriAuth.logActivity('CẤP PHÁT VẬT TƯ', `Cập nhật đợt cấp phát "${name}" (${payload.zones.length} xứ đồng)`);
    } else {
      payload.items = [
        { id: 'sup_' + Date.now().toString(36) + '_1', name: 'Giống lúa', rate_per_sao: 6, unit: 'kg', unit_price: 28000, decimals: 0, actual_issued: null, is_active: true }
      ];
      const created = AgriData.addSupplyCampaign(payload);
      this.activeCampaignId = created.id;
      if (window.AgriAuth) AgriAuth.logActivity('CẤP PHÁT VẬT TƯ', `Tạo mới đợt cấp phát "${name}" (${payload.zones.length} xứ đồng)`);
    }

    this.closeCampaignModal();
    this.render();
  },

  duplicateActiveCampaign() {
    if (!this.canAdmin()) return;
    const camp = this.getActiveCampaign();
    if (!camp) return;
    const copy = AgriData.duplicateSupplyCampaign(camp.id);
    if (copy) {
      this.activeCampaignId = copy.id;
      if (window.AgriAuth) AgriAuth.logActivity('CẤP PHÁT VẬT TƯ', `Nhân bản đợt cấp phát "${camp.name}"`);
      this.render();
    }
  },

  deleteActiveCampaign() {
    if (!this.canAdmin()) return;
    const camp = this.getActiveCampaign();
    if (!camp) return;
    if (!confirm(`Bạn có chắc muốn xóa đợt cấp phát "${camp.name}" và toàn bộ dữ liệu ký nhận của đợt này?`)) return;
    AgriData.deleteSupplyCampaign(camp.id);
    if (window.AgriAuth) AgriAuth.logActivity('CẤP PHÁT VẬT TƯ', `Xóa đợt cấp phát "${camp.name}"`);
    this.activeCampaignId = null;
    this.render();
  },

  // ---------------------------------------------------------------------------
  // SUPPLY ITEM CRUD MODAL
  // ---------------------------------------------------------------------------
  openItemModal(itemId = null) {
    if (!this.canAdmin()) {
      alert('Chỉ Quản trị viên / Kế toán mới có quyền cấu hình danh mục vật tư!');
      return;
    }
    const camp = this.getActiveCampaign();
    if (!camp) {
      alert('Vui lòng tạo đợt cấp phát trước!');
      return;
    }
    const isEdit = Boolean(itemId);
    const item = isEdit ? (camp.items || []).find(it => it.id === itemId) : null;

    document.getElementById('modal-supply-item-title').textContent = isEdit ? `Chỉnh Sửa Vật Tư: ${item.name}` : 'Thêm Vật Tư Vào Đợt Cấp Phát';
    document.getElementById('supply-item-id').value = item ? item.id : '';
    document.getElementById('supply-item-name').value = item ? item.name : '';
    document.getElementById('supply-item-unit').value = item ? (item.unit || 'kg') : 'kg';
    document.getElementById('supply-item-rate').value = item ? item.rate_per_sao : '6';
    document.getElementById('supply-item-price').value = item ? item.unit_price : '0';
    document.getElementById('supply-item-decimals').value = item ? String(Number(item.decimals) === 1 ? 1 : 0) : '0';
    document.getElementById('supply-item-actual').value = (item && item.actual_issued !== null && item.actual_issued !== undefined) ? item.actual_issued : '';
    document.getElementById('supply-item-active').value = item ? (item.is_active ? 'true' : 'false') : 'true';

    document.getElementById('modal-supply-item')?.classList.add('open');
    if (window.lucide) lucide.createIcons();
  },

  closeItemModal() {
    document.getElementById('modal-supply-item')?.classList.remove('open');
  },

  saveItemModal() {
    const camp = this.getActiveCampaign();
    if (!camp) return;

    const id = document.getElementById('supply-item-id').value.trim();
    const name = document.getElementById('supply-item-name').value.trim();
    const unit = document.getElementById('supply-item-unit').value.trim() || 'kg';
    const rate = parseFloat(document.getElementById('supply-item-rate').value) || 0;
    const price = parseFloat(document.getElementById('supply-item-price').value) || 0;
    const decimals = Number(document.getElementById('supply-item-decimals').value) === 1 ? 1 : 0;
    const actualRaw = document.getElementById('supply-item-actual').value.trim();
    const isActive = document.getElementById('supply-item-active').value === 'true';

    if (!name) {
      alert('Vui lòng nhập Tên vật tư!');
      return;
    }

    const payload = {
      name,
      unit,
      rate_per_sao: rate,
      unit_price: price,
      decimals,
      actual_issued: actualRaw === '' ? null : parseFloat(actualRaw),
      is_active: isActive
    };

    if (id) {
      AgriData.updateSupplyItem(camp.id, id, payload);
    } else {
      AgriData.addSupplyItem(camp.id, payload);
    }

    this.closeItemModal();
    this.render();
  },

  toggleItem(itemId) {
    if (!this.canAdmin()) return;
    const camp = this.getActiveCampaign();
    if (!camp) return;
    AgriData.toggleSupplyItem(camp.id, itemId);
    this.render();
  },

  deleteItem(itemId) {
    if (!this.canAdmin()) return;
    const camp = this.getActiveCampaign();
    if (!camp) return;
    const item = (camp.items || []).find(it => it.id === itemId);
    if (!confirm(`Xóa vật tư "${item?.name || ''}" khỏi đợt cấp phát này?`)) return;
    AgriData.deleteSupplyItem(camp.id, itemId);
    this.render();
  },

  // ---------------------------------------------------------------------------
  // FARMER RECEIPT SLIP PREVIEW & PRINT
  // ---------------------------------------------------------------------------
  previewFarmerSlip(farmerName) {
    const camp = this.getActiveCampaign();
    if (!camp) return;
    const activeItems = this.getActiveItems(camp);
    const plots = this.getCampaignPlots(camp).filter(p => String(p.ho_sx || p.chu_ruong || '').trim() === String(farmerName || '').trim());
    if (!plots.length) {
      alert('Không tìm thấy thửa ruộng nào của hộ này trong đợt cấp phát!');
      return;
    }

    this.selectedFarmerForSlip = farmerName;
    const first = plots[0];
    const totalArea = plots.reduce((s, p) => s + (parseFloat(p.tong_dt) || 0), 0);
    const totalsByItem = {};
    activeItems.forEach(it => { totalsByItem[it.id] = 0; });
    let totalMoney = 0;

    const plotRowsHtml = plots.map((p, i) => {
      const area = parseFloat(p.tong_dt) || 0;
      const calc = AgriData.calculateSupplyRow(area, activeItems);
      const dist = this.getPlotDistribution(camp, p.id);
      totalMoney += calc.total_amount;
      calc.breakdown.forEach(b => { totalsByItem[b.id] += b.qty_exact; });
      return `
        <tr>
          <td style="text-align:center;">${i + 1}</td>
          <td>${this.escapeHtml(p.chu_ruong || '-')}</td>
          <td>${this.escapeHtml(p.xu_dong || '-')}</td>
          <td style="text-align:right;">${this.fmtNum(area, 0)}</td>
          ${calc.breakdown.map(b => `<td style="text-align:right;">${this.fmtNum(b.qty_display, b.decimals)}</td>`).join('')}
          <td style="text-align:center;">${dist.status === 'received' ? '✓ Đã nhận' : 'Chưa nhận'}</td>
        </tr>
      `;
    }).join('');

    const content = document.getElementById('supply-receipt-content');
    if (content) {
      content.innerHTML = `
        <div class="supply-slip-doc">
          <div style="display:flex; justify-content:space-between; font-size:0.85rem; margin-bottom:10px;">
            <div>
              <strong>HTX DVSX KDTH HÒA TIẾN 2</strong><br>
              <span>Thôn/Điểm phát: ${this.escapeHtml(camp.location || 'An Trạch')}</span>
            </div>
            <div style="text-align:right;">
              <strong>Vụ: ${this.escapeHtml(camp.season || '')}</strong><br>
              <span>Ngày in: ${new Date().toLocaleDateString('vi-VN')}</span>
            </div>
          </div>
          <h3 style="text-align:center; margin:8px 0 4px; text-transform:uppercase; font-size:1.05rem;">PHIẾU CẤP PHÁT VẬT TƯ NÔNG NGHIỆP</h3>
          <div style="text-align:center; font-size:0.84rem; color:var(--text-muted); margin-bottom:12px;">${this.escapeHtml(camp.name)}</div>

          <div style="border:1px solid var(--border-color); border-radius:8px; padding:10px 12px; margin-bottom:12px; font-size:0.88rem; display:grid; grid-template-columns:1fr 1fr; gap:6px;">
            <div>Hộ sản xuất nhận vật tư: <strong>${this.escapeHtml(farmerName)}</strong></div>
            <div>Điện thoại: <strong>${this.escapeHtml(first.dien_thoai || '-')}</strong></div>
            <div>Địa bàn / Tổ: <strong>${this.escapeHtml(first.dia_chi || '-')}</strong></div>
            <div>Tổng diện tích: <strong>${this.fmtNum(totalArea, 0)} m² (${this.fmtNum(totalArea / 500, 2)} sào)</strong></div>
          </div>

          <div class="table-responsive">
            <table class="data-table" style="font-size:0.82rem;">
              <thead>
                <tr>
                  <th width="36">STT</th>
                  <th>Chủ đất</th>
                  <th>Xứ đồng / Lô</th>
                  <th class="num-cell">DT (m²)</th>
                  ${activeItems.map(it => `<th class="num-cell">${this.escapeHtml(it.name)} (${this.escapeHtml(it.unit)})</th>`).join('')}
                  <th class="center-cell">Trạng thái</th>
                </tr>
              </thead>
              <tbody>${plotRowsHtml}</tbody>
              <tfoot>
                <tr class="supply-total-row">
                  <td colspan="3" style="text-align:center;"><strong>TỔNG CỘNG (${plots.length} thửa)</strong></td>
                  <td class="num-cell"><strong>${this.fmtNum(totalArea, 0)}</strong></td>
                  ${activeItems.map(it => `<td class="num-cell"><strong>${this.fmtNum(totalsByItem[it.id] || 0, Number(it.decimals) === 1 ? 1 : 0)}</strong></td>`).join('')}
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div style="margin-top:10px; font-size:0.88rem; text-align:right;">
            Tổng giá trị vật tư theo định mức: <strong style="color:var(--primary); font-size:1rem;">${this.fmtMoney(totalMoney)}</strong>
          </div>

          <div style="display:flex; justify-content:space-around; text-align:center; margin-top:24px; font-size:0.85rem;">
            <div><strong>CÁN BỘ GIAO VẬT TƯ</strong><br><em style="color:var(--text-muted);">(Ký, ghi rõ họ tên)</em></div>
            <div><strong>HỘ NÔNG DÂN NHẬN</strong><br><em style="color:var(--text-muted);">(Ký, ghi rõ họ tên)</em></div>
          </div>
        </div>
      `;
    }

    document.getElementById('modal-supply-receipt')?.classList.add('open');
    if (window.lucide) lucide.createIcons();
  },

  closeReceiptModal() {
    document.getElementById('modal-supply-receipt')?.classList.remove('open');
  },

  printCurrentSlip() {
    const content = document.getElementById('supply-receipt-content')?.innerHTML;
    if (!content) return;
    const win = window.open('', '_blank', 'width=820,height=650');
    if (!win) return;
    win.document.write(`
      <!DOCTYPE html>
      <html lang="vi">
      <head>
        <meta charset="UTF-8">
        <title>Phiếu Cấp Phát Vật Tư - ${this.escapeHtml(this.selectedFarmerForSlip || '')}</title>
        <style>
          body { font-family: 'Times New Roman', serif; padding: 18px; color: #000; font-size: 13px; }
          table { width: 100%; border-collapse: collapse; margin-top: 8px; }
          th, td { border: 1px solid #000; padding: 5px 6px; }
          th { background: #f2f2f2; text-align: center; }
          .num-cell { text-align: right; }
          .center-cell { text-align: center; }
          .supply-total-row { font-weight: bold; background: #f7f7f7; }
          @media print { @page { size: A5 landscape; margin: 10mm; } }
        </style>
      </head>
      <body>
        ${content}
        <script>window.onload = function(){ window.print(); };<\/script>
      </body>
      </html>
    `);
    win.document.close();
  },

  // ---------------------------------------------------------------------------
  // ZALO MESSAGE PREVIEW & COPY
  // ---------------------------------------------------------------------------
  openZaloPreview(farmerName) {
    const camp = this.getActiveCampaign();
    if (!camp) return;
    const activeItems = this.getActiveItems(camp);
    const plots = this.getCampaignPlots(camp).filter(p => String(p.ho_sx || p.chu_ruong || '').trim() === String(farmerName || '').trim());
    if (!plots.length) return;

    const totalArea = plots.reduce((s, p) => s + (parseFloat(p.tong_dt) || 0), 0);
    const zones = Array.from(new Set(plots.map(p => p.xu_dong).filter(Boolean))).join(', ');
    const totalsByItem = {};
    activeItems.forEach(it => { totalsByItem[it.id] = 0; });
    let totalMoney = 0;

    plots.forEach(p => {
      const calc = AgriData.calculateSupplyRow(p.tong_dt, activeItems);
      totalMoney += calc.total_amount;
      calc.breakdown.forEach(b => { totalsByItem[b.id] += b.qty_exact; });
    });

    const lines = [
      `🌾 THÔNG BÁO CẤP PHÁT VẬT TƯ - HTX HÒA TIẾN 2`,
      `Đợt: ${camp.name} (${camp.season})`,
      `Hộ nhận: ${farmerName}`,
      `Xứ đồng: ${zones} (${plots.length} thửa • ${this.fmtNum(totalArea, 0)} m² / ${this.fmtNum(totalArea / 500, 2)} sào)`,
      `------------------------`,
      `📦 ĐỊNH MỨC VẬT TƯ NHẬN:`
    ];
    activeItems.forEach(it => {
      const dec = Number(it.decimals) === 1 ? 1 : 0;
      lines.push(`• ${it.name}: ${this.fmtNum(totalsByItem[it.id] || 0, dec)} ${it.unit}`);
    });
    lines.push(`------------------------`);
    lines.push(`💰 Giá trị định mức: ${this.fmtMoney(totalMoney)}`);
    lines.push(`📍 Điểm nhận: ${camp.location || 'An Trạch'}. Kính mời bà con mang theo giấy tờ đến ký nhận đúng thời gian!`);

    this.lastCopiedZaloText = lines.join('\n');
    const areaEl = document.getElementById('supply-zalo-preview-text');
    if (areaEl) areaEl.value = this.lastCopiedZaloText;

    document.getElementById('modal-supply-zalo')?.classList.add('open');
    if (window.lucide) lucide.createIcons();
  },

  closeZaloModal() {
    document.getElementById('modal-supply-zalo')?.classList.remove('open');
  },

  async copyZaloMessage() {
    const text = document.getElementById('supply-zalo-preview-text')?.value || this.lastCopiedZaloText;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const ta = document.getElementById('supply-zalo-preview-text');
      if (ta) { ta.select(); document.execCommand('copy'); }
    }
    if (window.AgriSync) AgriSync.showLiveToast('Đã copy tin nhắn thông báo cấp phát vật tư!');
    else alert('Đã copy nội dung để dán gửi Zalo!');
  },

  // ---------------------------------------------------------------------------
  // PRINT FULL A4 LANDSCAPE DISTRIBUTION SIGN-OFF LIST (EXCEL TEMPLATE)
  // ---------------------------------------------------------------------------
  printDistributionList() {
    const camp = this.getActiveCampaign();
    if (!camp) return;
    const activeItems = this.getActiveItems(camp);
    const rows = this.filteredRows.length > 0 ? this.filteredRows : this.getCampaignPlots(camp);
    if (!rows.length) {
      alert('Không có dữ liệu để in!');
      return;
    }

    let sumArea = 0;
    let sumMoney = 0;
    const sumByItem = {};
    const moneyByItem = {};
    activeItems.forEach(it => { sumByItem[it.id] = 0; moneyByItem[it.id] = 0; });

    const bodyRowsHtml = rows.map((p, idx) => {
      const area = parseFloat(p.tong_dt) || 0;
      const calc = AgriData.calculateSupplyRow(area, activeItems);
      const dist = this.getPlotDistribution(camp, p.id);
      sumArea += area;
      sumMoney += calc.total_amount;
      calc.breakdown.forEach(b => {
        sumByItem[b.id] += b.qty_exact;
        moneyByItem[b.id] += b.amount;
      });
      return `
        <tr>
          <td class="center">${String(idx + 1).padStart(2, '0')}</td>
          <td>${this.escapeHtml(p.chu_ruong || '')}</td>
          <td>${this.escapeHtml(p.ho_sx || '')}</td>
          <td class="center">${this.escapeHtml(p.xu_dong || '')}</td>
          <td class="num">${this.fmtNum(area, 0)}</td>
          ${calc.breakdown.map(b => `<td class="num">${this.fmtNum(b.qty_display, b.decimals)}</td>`).join('')}
          <td class="center">${dist.status === 'received' ? 'Đã nhận' : ''}</td>
        </tr>
      `;
    }).join('');

    const totalSao = sumArea / 500;
    const hasAnyActual = activeItems.some(it => it.actual_issued !== null && it.actual_issued !== undefined && it.actual_issued !== '');
    const actualMoneySum = activeItems.reduce((s, it) => {
      if (it.actual_issued == null || it.actual_issued === '') return s;
      return s + Math.round(Number(it.actual_issued) * (parseFloat(it.unit_price) || 0));
    }, 0);

    const win = window.open('', '_blank', 'width=1100,height=800');
    if (!win) return;
    win.document.write(`
      <!DOCTYPE html>
      <html lang="vi">
      <head>
        <meta charset="UTF-8">
        <title>${this.escapeHtml(camp.name)} - ${this.escapeHtml(camp.season)}</title>
        <style>
          body { font-family: 'Times New Roman', serif; padding: 14px; color: #000; font-size: 11.5px; line-height: 1.25; }
          .title { text-align: center; font-size: 15px; font-weight: bold; text-transform: uppercase; margin: 4px 0; }
          .sub { text-align: center; font-style: italic; margin-bottom: 10px; }
          table { width: 100%; border-collapse: collapse; margin-top: 6px; }
          th, td { border: 1px solid #000; padding: 3px 5px; }
          th { background: #efefef; text-align: center; }
          .center { text-align: center; }
          .num { text-align: right; }
          .sum-row { font-weight: bold; background: #f3f4f6; }
          .footer { display: flex; justify-content: space-around; text-align: center; margin-top: 22px; font-size: 12px; }
          @media print { @page { size: A4 landscape; margin: 8mm; } }
        </style>
      </head>
      <body>
        <div class="title">DANH SÁCH HỘ NHẬN VẬT TƯ THAM GIA ${this.escapeHtml(camp.name)}</div>
        <div class="sub">Địa điểm: ${this.escapeHtml(camp.location || 'An Trạch')} • Vụ: ${this.escapeHtml(camp.season || '')} • Tổng cộng: ${rows.length} thửa (${this.fmtNum(totalSao, 1)} sào)</div>
        <table>
          <thead>
            <tr>
              <th width="34">STT</th>
              <th>Chủ đất</th>
              <th>Hộ sản xuất</th>
              <th>Xứ đồng / Lô</th>
              <th>Diện tích (m²)</th>
              ${activeItems.map(it => `<th>${this.escapeHtml(it.name)}<br><small style="font-weight:normal;">(${this.fmtNum(it.rate_per_sao, Number(it.decimals) === 1 ? 1 : 0)} ${this.escapeHtml(it.unit)}/sào)</small></th>`).join('')}
              <th width="85">Ký nhận</th>
            </tr>
          </thead>
          <tbody>
            ${bodyRowsHtml}
            <tr class="sum-row">
              <td colspan="4" class="center">CỘNG</td>
              <td class="num">${this.fmtNum(sumArea, 0)}</td>
              ${activeItems.map(it => `<td class="num">${this.fmtNum(sumByItem[it.id] || 0, Number(it.decimals) === 1 ? 1 : 0)}</td>`).join('')}
              <td></td>
            </tr>
            <tr>
              <td colspan="4" class="center"><strong>GIÁ (VNĐ)</strong></td>
              <td class="center">-</td>
              ${activeItems.map(it => `<td class="num">${this.fmtNum(it.unit_price, 0)}</td>`).join('')}
              <td></td>
            </tr>
            <tr class="sum-row">
              <td colspan="4" class="center">TỔNG TIỀN ĐỊNH MỨC</td>
              <td class="center">-</td>
              ${activeItems.map(it => `<td class="num">${this.fmtNum(moneyByItem[it.id] || 0, 0)}</td>`).join('')}
              <td class="num">${this.fmtNum(sumMoney, 0)}</td>
            </tr>
            ${hasAnyActual ? `
              <tr>
                <td colspan="4" class="center"><strong>THỰC XUẤT KHO</strong></td>
                <td class="num">${this.fmtNum(totalSao, 1)} sào</td>
                ${activeItems.map(it => `<td class="num">${it.actual_issued != null && it.actual_issued !== '' ? this.fmtNum(it.actual_issued, Number(it.decimals) === 1 ? 1 : 0) : '-'}</td>`).join('')}
                <td></td>
              </tr>
              <tr>
                <td colspan="4" class="center"><strong>TỔNG TIỀN THỰC XUẤT</strong></td>
                <td class="center">-</td>
                ${activeItems.map(it => {
                  if (it.actual_issued == null || it.actual_issued === '') return '<td class="num">-</td>';
                  return `<td class="num">${this.fmtNum(Math.round(Number(it.actual_issued) * (parseFloat(it.unit_price) || 0)), 0)}</td>`;
                }).join('')}
                <td class="num"><strong>${this.fmtNum(actualMoneySum, 0)}</strong></td>
              </tr>
              <tr>
                <td colspan="4" class="center"><strong>BÌNH QUÂN THỰC TẾ / SÀO</strong></td>
                <td class="center">500 m²/sào</td>
                ${activeItems.map(it => {
                  if (it.actual_issued == null || it.actual_issued === '' || totalSao <= 0) return '<td class="num">-</td>';
                  return `<td class="num">${this.fmtNum(Number(it.actual_issued) / totalSao, 2)}</td>`;
                }).join('')}
                <td></td>
              </tr>
            ` : ''}
          </tbody>
        </table>
        <div class="footer">
          <div><strong>${this.escapeHtml(camp.signer_left || 'ĐẠI DIỆN BND THÔN')}</strong><br><em>(Ký, ghi rõ họ tên)</em></div>
          <div><strong>${this.escapeHtml(camp.signer_right || 'ĐẠI DIỆN HTX HÒA TIẾN 2')}</strong><br><em>(Ký tên, đóng dấu)</em></div>
        </div>
        <script>window.onload = function(){ window.print(); };<\/script>
      </body>
      </html>
    `);
    win.document.close();
  },

  // ---------------------------------------------------------------------------
  // EXPORT CSV (UTF-8 WITH BOM)
  // ---------------------------------------------------------------------------
  exportToExcel() {
    const camp = this.getActiveCampaign();
    if (!camp) return;
    const activeItems = this.getActiveItems(camp);
    const rows = this.filteredRows.length > 0 ? this.filteredRows : this.getCampaignPlots(camp);
    if (!rows.length) {
      alert('Không có dữ liệu để xuất Excel!');
      return;
    }

    const q = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    let csv = '\uFEFF';
    csv += q(`DANH SÁCH HỘ NHẬN VẬT TƯ - ${camp.name} (${camp.season}) - ${camp.location}`) + '\n';
    csv += ['STT', 'Chủ đất', 'Hộ sản xuất', 'Xứ đồng / Lô', 'Diện tích (m2)', ...activeItems.map(it => q(`${it.name} (${it.unit})`)), 'Thành tiền định mức (VNĐ)', 'Trạng thái ký nhận', 'Ngày nhận'].join(',') + '\n';

    let sumArea = 0;
    let sumMoney = 0;
    const sumByItem = {};
    const moneyByItem = {};
    activeItems.forEach(it => { sumByItem[it.id] = 0; moneyByItem[it.id] = 0; });

    rows.forEach((p, idx) => {
      const area = parseFloat(p.tong_dt) || 0;
      const calc = AgriData.calculateSupplyRow(area, activeItems);
      const dist = this.getPlotDistribution(camp, p.id);
      sumArea += area;
      sumMoney += calc.total_amount;
      calc.breakdown.forEach(b => {
        sumByItem[b.id] += b.qty_exact;
        moneyByItem[b.id] += b.amount;
      });
      csv += [
        idx + 1,
        q(p.chu_ruong || ''),
        q(p.ho_sx || ''),
        q(p.xu_dong || ''),
        area,
        ...calc.breakdown.map(b => b.qty_display),
        calc.total_amount,
        q(dist.status === 'received' ? 'Đã nhận' : 'Chưa nhận'),
        q(dist.received_at ? new Date(dist.received_at).toLocaleDateString('vi-VN') : '')
      ].join(',') + '\n';
    });

    const totalSao = sumArea / 500;
    csv += ['', q('CỘNG'), '', '', Math.round(sumArea), ...activeItems.map(it => Number((sumByItem[it.id] || 0).toFixed(Number(it.decimals) === 1 ? 1 : 0))), sumMoney, '', ''].join(',') + '\n';
    csv += ['', q('GIÁ'), '', '', '', ...activeItems.map(it => it.unit_price || 0), '', '', ''].join(',') + '\n';
    csv += ['', q('TỔNG TIỀN'), '', '', '', ...activeItems.map(it => moneyByItem[it.id] || 0), sumMoney, '', ''].join(',') + '\n';
    csv += ['', q('THỰC XUẤT KHO'), '', '', Number(totalSao.toFixed(1)), ...activeItems.map(it => it.actual_issued != null ? it.actual_issued : ''), '', '', ''].join(',') + '\n';

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    const safeName = camp.id || 'cap_phat_vat_tu';
    link.setAttribute('download', `Cap_Phat_Vat_Tu_${safeName}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
};

window.AgriSupplies = AgriSupplies;
