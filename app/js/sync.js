/**
 * AGRIGIS ULTRA-RESILIENT MULTI-TIER REAL-TIME & OFFLINE-FIRST DATABASE ENGINE
 * (Hệ Thống Đồng Bộ CSDL Thời Gian Thực Đa Tầng & Ngoại Tuyến Tại Ruộng)
 * 
 * 4 TẦNG ĐỒNG BỘ ĐỘC LẬP & TƯƠNG HỖ:
 * 1. Tầng 1 (Supabase Realtime WebSocket): Lắng nghe sự kiện postgres_changes trực tiếp (< 50ms).
 * 2. Tầng 2 (Supabase Realtime Broadcast): Truyền gói tin P2P tức thời giữa các trình duyệt.
 * 3. Tầng 3 (Cloud Heartbeat Polling): Tự động quét kiểm tra định kỳ mỗi 4 giây (chống mất gói tin khi ngủ/đổi mạng).
 * 4. Tầng 4 (Local BroadcastChannel & Offline Queue): Đồng bộ liên tab và lưu đệm an toàn khi mất sóng 4G.
 */

const AgriSync = {
  isOnline: navigator.onLine,
  syncQueue: [],
  broadcastQueue: [],
  broadcastChannel: null,
  supabaseChannel: null,
  isSupabaseSubscribed: false,
  pollTimer: null,
  lastSyncTime: Date.now(),
  lastSuppliesPushSig: '',
  suppliesTableMissing: false,
  gisTableMissing: false,
  gisUserStateTableMissing: false,
  lastAppliedGisUserStateAt: 0,
  deviceId: (function () {
    try {
      if (typeof sessionStorage !== 'undefined') {
        let id = sessionStorage.getItem('agrigis_device_id');
        if (!id) {
          id = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
          sessionStorage.setItem('agrigis_device_id', id);
        }
        return id;
      }
    } catch (e) {}
    return 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  })(),

  getDataStore() {
    if (typeof AgriData !== 'undefined' && AgriData) return AgriData;
    if (typeof window !== 'undefined' && window.AgriData) return window.AgriData;
    return null;
  },

  init() {
    this.setupBroadcastChannel();
    this.setupNetworkListeners();
    this.loadSyncQueue();
    this.setupSupabaseRealtime();
    this.pullCloudData(false);
    this.startCloudPolling();
    this.updateStatusBadge();
  },

  // ---------------------------------------------------------------------------
  // 1. SUPABASE REALTIME WEBSOCKET & POSTGRES CHANGES
  // ---------------------------------------------------------------------------
  setupSupabaseRealtime() {
    const client = window.supabaseClient || (window.SupabaseConfig && SupabaseConfig.getClient());
    if (!client) {
      console.warn('⚠️ [AgriSync] Đang đợi Supabase SDK sẵn sàng...');
      setTimeout(() => this.setupSupabaseRealtime(), 1200);
      return;
    }

    try {
      if (this.supabaseChannel) {
        try { client.removeChannel(this.supabaseChannel); } catch (e) {}
      }

      console.log('🔌 [AgriSync] Đang mở kênh Supabase Realtime WebSocket...');

      this.supabaseChannel = client.channel('agrigis_realtime_db', {
        config: {
          broadcast: { self: false }
        }
      })
      // 1. Lắng nghe thay đổi bảng Phiên Cân Lúa (purchasing_sessions)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'purchasing_sessions' }, payload => {
        console.log('⚡ [Supabase Realtime] postgres_changes purchasing_sessions:', payload);
        this.handleRemotePurchasingChange(payload);
      })
      // 2. Lắng nghe thay đổi bảng Sổ Bộ Thửa Ruộng (plots)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'plots' }, payload => {
        console.log('⚡ [Supabase Realtime] postgres_changes plots:', payload);
        this.handleRemotePlotChange(payload);
      })
      // 3. Lắng nghe thay đổi bảng Phí Dịch Vụ (service_payments)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'service_payments' }, payload => {
        console.log('⚡ [Supabase Realtime] postgres_changes service_payments:', payload);
        this.handleRemotePaymentChange(payload);
      })
      // 3b. Lắng nghe thay đổi bảng Cấp Phát Vật Tư (supply_campaigns)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'supply_campaigns' }, payload => {
        console.log('⚡ [Supabase Realtime] postgres_changes supply_campaigns:', payload);
        this.handleRemoteSupplyChange(payload);
      })
      // 3c. Lắng nghe thay đổi bảng Bản Đồ GIS (gis_zones)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'gis_zones' }, payload => {
        console.log('⚡ [Supabase Realtime] postgres_changes gis_zones:', payload);
        this.handleRemoteGisZoneChange(payload);
      })
      // 3d. Lắng nghe thay đổi trạng thái bản đồ theo tài khoản (gis_user_state)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'gis_user_state' }, payload => {
        console.log('⚡ [Supabase Realtime] postgres_changes gis_user_state:', payload);
        this.handleRemoteGisUserStateChange(payload);
      })
      // 4. Lắng nghe Broadcast Message tức thì giữa các thiết bị (< 50ms)
      .on('broadcast', { event: 'agrigis_sync_packet' }, ({ payload }) => {
        console.log('⚡ [Supabase Broadcast] Nhận tin nhắn tức thì từ thiết bị khác:', payload);
        this.handleIncomingBroadcast(payload, false);
      })
      .subscribe((status, err) => {
        console.log('📡 [Supabase Realtime WebSocket Status]:', status);
        if (status === 'SUBSCRIBED') {
          this.isSupabaseSubscribed = true;
          this.updateStatusBadge('online');
          this.flushBroadcastQueue();
          console.log('✅ [AgriSync] Đã kích hoạt kênh Realtime 2 Chiều thành công!');

          // Yêu cầu đồng bộ toàn bộ trạng thái hệ thống từ các máy trạm đang mở
          setTimeout(() => {
            this.broadcastEvent('REQUEST_FULL_SYSTEM_STATE', { time: Date.now() });
          }, 600);
        } else if (status === 'CHANNEL_ERROR') {
          this.isSupabaseSubscribed = false;
          console.warn('⚠️ [AgriSync] Kênh Realtime báo lỗi (có thể do kết nối mạng):', err);
          this.updateStatusBadge();
        } else if (status === 'TIMED_OUT' || status === 'CLOSED') {
          this.isSupabaseSubscribed = false;
          this.updateStatusBadge();
        }
      });

    } catch (err) {
      console.warn('⚠️ [AgriSync] Ngoại lệ khi khởi tạo Realtime:', err);
    }
  },

  // ---------------------------------------------------------------------------
  // 2. SMART CLOUD POLLING (ĐỒNG BỘ ĐỊNH KỲ DỰ PHÒNG KHÔNG SỢ MẤT DỮ LIỆU)
  // ---------------------------------------------------------------------------
  startCloudPolling() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    // Tự động kiểm tra phiên cân mới mỗi 4 giây
    this.pollTimer = setInterval(() => {
      if (this.isOnline) {
        this.pullCloudData(true);
      }
    }, 4000);

    // Kéo dữ liệu ngay khi người dùng chuyển lại tab (focus)
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('focus', () => {
        if (this.isOnline) {
          this.pullCloudData(true);
          this.processSyncQueue();
        }
      });
    }
  },

  // ---------------------------------------------------------------------------
  // 3. TẢI DỮ LIỆU TỪ SUPABASE CLOUD (PULL DATA)
  // ---------------------------------------------------------------------------
  async pullCloudData(isSilent = false) {
    const client = window.supabaseClient || (window.SupabaseConfig && SupabaseConfig.getClient());
    if (!client || !this.isOnline) return;

    try {
      const { data: remoteSessions, error } = await client
        .from('purchasing_sessions')
        .select('*')
        .order('created_datetime', { ascending: false })
        .limit(300);

      if (error) {
        // Nếu lỗi do bảng chưa tồn tại trên Supabase, ghi log nhẹ (KHÔNG thoát sớm để vẫn kéo được profiles & supply_campaigns)
        if (error.code === '42P01') {
          console.warn('⚠️ [AgriSync] Bảng "purchasing_sessions" chưa được tạo trên Supabase.');
        } else {
          console.warn('⚠️ [AgriSync] Lỗi khi pull dữ liệu từ Supabase:', error.message);
        }
      } else if (Array.isArray(remoteSessions)) {
        const dataStore = this.getDataStore();
        if (dataStore) {
          if (!dataStore.data) dataStore.data = {};
          if (!dataStore.data.purchasing_sessions) dataStore.data.purchasing_sessions = [];

          const formattedList = remoteSessions.map(rs => ({
            id: rs.id,
            stt: rs.stt || 1,
            ngay_can: (rs.created_datetime || rs.created_at || '').replace('T', ' ').substring(0, 19),
            ho_sx: rs.farmer_name || rs.ho_sx || 'Hộ nông dân',
            dia_chi: rs.farmer_address || rs.dia_chi || '',
            dien_thoai: rs.farmer_phone || rs.dien_thoai || '',
            xu_dong: rs.xu_dong || '',
            can_bo_can: rs.can_bo_can || 'Cán bộ cân',
            xe_nhan: rs.xe_nhan || 'Xe nhận',
            loai_giong: rs.loai_giong || 'J02',
            chi_tiet_can: Array.isArray(rs.batches_json) ? rs.batches_json : (rs.chi_tiet_can || []),
            tong_so_bao: Number(rs.tong_so_bao || 0),
            luong_tuoi_kg: Number(rs.luong_tuoi_kg || 0),
            ty_le_tru_pct: rs.tru_do_am_pct != null ? Number(rs.tru_do_am_pct) : (rs.ty_le_tru_pct != null ? Number(rs.ty_le_tru_pct) : 12),
            luong_kho_kg: Number(rs.luong_kho_kg || 0),
            don_gia_kg: Number(rs.don_gia_kg || 8500),
            thanh_tien: Number(rs.thanh_tien || 0),
            ghi_chu: rs.note || rs.ghi_chu || ''
          }));

          const localList = dataStore.data.purchasing_sessions || [];
          const isDifferent = localList.length !== formattedList.length ||
            JSON.stringify(localList.map(s => s.id)) !== JSON.stringify(formattedList.map(s => s.id));

          if (isDifferent) {
            dataStore.data.purchasing_sessions = formattedList;
            dataStore.saveCustomRawData();
            dataStore.persist();

            if (window.AgriPurchasing) {
              AgriPurchasing.populateFilterDropdowns();
              AgriPurchasing.filterSessions();
            }
            if (window.AgriAnalytics) {
              AgriAnalytics.renderKPIs();
            }

            if (!isSilent && formattedList.length > localList.length) {
              this.showLiveToast(`🌾 [Realtime] Đã tự động đồng bộ ${formattedList.length} phiên cân từ đám mây!`);
            }
            console.log(`✅ [AgriSync] Đồng bộ chính xác ${formattedList.length} phiên cân từ Supabase Cloud!`);
          }
        }
      }

      // 2. Kéo dữ liệu hồ sơ cán bộ / thành viên từ Supabase profiles
      try {
        const { data: remoteProfiles, error: profileErr } = await client
          .from('profiles')
          .select('*')
          .limit(100);

        if (!profileErr && Array.isArray(remoteProfiles) && remoteProfiles.length > 0 && window.AgriAuth) {
          const currentUsers = AgriAuth.users || [];
          let userChanged = false;

          remoteProfiles.forEach(rp => {
            const idx = currentUsers.findIndex(u => u.id === rp.id || u.username === rp.username);
            const formattedU = {
              id: rp.id,
              username: rp.username,
              fullname: rp.fullname,
              role: rp.role || 'farmer',
              roleName: rp.role_name || rp.role,
              phone: rp.phone || '',
              cccd: rp.cccd || '',
              ngay_sinh: rp.ngay_sinh || '',
              gioi_tinh: rp.gioi_tinh || 'Nam',
              dia_chi: rp.dia_chi || '',
              to_dan_pho: rp.to_dan_pho || 'Tất cả',
              assigned_zones: rp.assigned_zones || ['Tất cả'],
              email: rp.email || '',
              pin: rp.pin || '1234',
              ghi_chu: rp.ghi_chu || '',
              date_joined: rp.created_at ? rp.created_at.slice(0, 10) : '2023-01-01',
              active: rp.status !== 'locked'
            };

            if (idx >= 0) {
              if (currentUsers[idx].fullname !== formattedU.fullname || currentUsers[idx].role !== formattedU.role || currentUsers[idx].active !== formattedU.active) {
                currentUsers[idx] = { ...currentUsers[idx], ...formattedU };
                userChanged = true;
              }
            } else {
              currentUsers.push(formattedU);
              userChanged = true;
            }
          });

          if (userChanged) {
            AgriAuth.users = currentUsers;
            AgriAuth.saveUsers(false);
            if (window.AgriAdmin) {
              AgriAdmin.renderKPIsRibbon();
              AgriAdmin.renderUsersTable();
            }
            AgriAuth.updateUserUI();
          }
        }
      } catch (pErr) {}

      // 3. Kéo & hợp nhất thông minh dữ liệu Cấp Phát Vật Tư (supply_campaigns)
      await this.pullSupplyCampaigns(isSilent);

      // 4. Kéo & hợp nhất thông minh dữ liệu Bản Đồ GIS (gis_zones)
      try {
        await this.pullGisZones(isSilent);
      } catch (gzErr) {
        console.warn('⚠️ [AgriSync] pullGisZones warning:', gzErr);
      }

      // 5. Kéo trạng thái bản đồ & góc nhìn theo tài khoản đang đăng nhập (gis_user_state)
      try {
        await this.pullGisUserState(isSilent);
      } catch (guErr) {
        console.warn('⚠️ [AgriSync] pullGisUserState warning:', guErr);
      }

    } catch (err) {
      console.warn('⚠️ [AgriSync] pullCloudData exception:', err);
    }
  },

  isSupplyTableMissingError(error) {
    if (!error) return false;
    const msg = String(error.message || '');
    return error.code === '42P01' || error.code === 'PGRST205' ||
      /supply_campaigns|schema cache|does not exist/i.test(msg);
  },

  formatSupplyCampaignForCloud(c) {
    return {
      id: String(c.id),
      name: c.name || 'Đợt cấp phát',
      season: c.season || '',
      location: c.location || '',
      zones: Array.isArray(c.zones) ? c.zones : [],
      items: Array.isArray(c.items) ? c.items : [],
      distributions: (c.distributions && typeof c.distributions === 'object') ? c.distributions : {},
      signer_left: c.signer_left || '',
      signer_right: c.signer_right || '',
      created_at: c.created_at || new Date().toISOString(),
      updated_at: c.updated_at || new Date().toISOString()
    };
  },

  getSuppliesSignature(campaigns) {
    if (!Array.isArray(campaigns)) return '';
    return JSON.stringify(campaigns.map(c => ({
      id: c.id,
      name: c.name,
      season: c.season,
      location: c.location,
      zones: c.zones || [],
      items: c.items || [],
      distributions: c.distributions || {},
      signer_left: c.signer_left || '',
      signer_right: c.signer_right || '',
      updated_at: c.updated_at || null
    })));
  },

  async pullSupplyCampaigns(isSilent = false) {
    const client = window.supabaseClient || (window.SupabaseConfig && SupabaseConfig.getClient());
    const dataStore = this.getDataStore();
    if (!client || !this.isOnline || !dataStore || !dataStore.data) return { ok: false, reason: 'offline' };

    try {
      const { data: remoteRows, error } = await client
        .from('supply_campaigns')
        .select('*');

      if (error) {
        if (this.isSupplyTableMissingError(error)) {
          this.suppliesTableMissing = true;
          if (!isSilent) {
            console.warn('⚠️ [AgriSync] Bảng "supply_campaigns" chưa được tạo trên Supabase. Giữ nguyên dữ liệu trên máy.');
          }
          return { ok: false, reason: 'missing_table', error };
        }
        console.warn('⚠️ [AgriSync] Lỗi kéo supply_campaigns từ Supabase:', error.message);
        return { ok: false, reason: 'error', error };
      }

      this.suppliesTableMissing = false;
      dataStore.ensureSupplyData();
      const localList = dataStore.data.supply_campaigns || [];
      const remoteList = Array.isArray(remoteRows) ? remoteRows : [];

      const result = dataStore.mergeSupplyCampaigns(localList, remoteList);

      if (result.changedLocal) {
        dataStore.data.supply_campaigns = result.campaigns;
        dataStore.saveCustomRawData();
        dataStore.persist();
        if (window.AgriSupplies && typeof window.AgriSupplies.render === 'function') {
          window.AgriSupplies.render();
        }
        if (!isSilent) {
          this.showLiveToast('📦 [Realtime] Đã đồng bộ số liệu cấp phát vật tư từ đám mây!');
        }
      }

      if (result.localHasNewerData) {
        const sig = this.getSuppliesSignature(result.campaigns);
        if (sig && sig !== this.lastSuppliesPushSig) {
          await this.pushSuppliesToCloud(result.campaigns, false);
        }
      }

      return { ok: true, changedLocal: result.changedLocal, localHasNewerData: result.localHasNewerData, remoteCount: remoteList.length };
    } catch (err) {
      console.warn('⚠️ [AgriSync] pullSupplyCampaigns exception:', err);
      return { ok: false, reason: 'exception', error: err };
    }
  },

  async pushSuppliesToCloud(campaigns, isManual = false) {
    const client = window.supabaseClient || (window.SupabaseConfig && SupabaseConfig.getClient());
    if (!client || !this.isOnline) {
      if (isManual) this.showLiveToast('⚠️ Thiết bị đang ngoại tuyến (Offline). Dữ liệu đã lưu an toàn trên máy.');
      return { ok: false, reason: 'offline' };
    }
    const dataStore = this.getDataStore();
    const list = Array.isArray(campaigns) ? campaigns : ((dataStore && dataStore.data && dataStore.data.supply_campaigns) || []);
    if (!list.length) return { ok: true, count: 0 };

    try {
      const payload = list.map(c => this.formatSupplyCampaignForCloud(c));
      const { error } = await client
        .from('supply_campaigns')
        .upsert(payload, { onConflict: 'id' });

      if (error) {
        if (this.isSupplyTableMissingError(error)) {
          this.suppliesTableMissing = true;
          if (isManual) {
            this.showLiveToast('⚠️ Chưa tạo bảng supply_campaigns trên Supabase! Hãy chạy SQL tạo bảng trước.');
          }
          return { ok: false, reason: 'missing_table', error };
        }
        console.warn('⚠️ [AgriSync] Lỗi đẩy supply_campaigns lên Supabase:', error.message);
        return { ok: false, reason: 'error', error };
      }

      this.suppliesTableMissing = false;
      this.lastSuppliesPushSig = this.getSuppliesSignature(list);
      console.log(`✅ [AgriSync] Đã đẩy ${payload.length} đợt cấp phát vật tư lên Supabase Cloud!`);
      if (isManual) {
        const totalReceived = list.reduce((sum, c) => {
          const dist = (c && c.distributions) || {};
          return sum + Object.values(dist).filter(d => d && d.status === 'received').length;
        }, 0);
        this.showLiveToast(`☁️ Đã đồng bộ thành công (${totalReceived} lô đã phát) lên Supabase!`);
      }
      return { ok: true, count: payload.length };
    } catch (err) {
      console.warn('⚠️ [AgriSync] pushSuppliesToCloud exception:', err);
      return { ok: false, reason: 'exception', error: err };
    }
  },

  async deleteSupplyCampaignFromCloud(campaignId) {
    const client = window.supabaseClient || (window.SupabaseConfig && SupabaseConfig.getClient());
    if (!client || !this.isOnline || !campaignId) return { ok: false, reason: 'offline' };
    try {
      const { error } = await client
        .from('supply_campaigns')
        .delete()
        .eq('id', String(campaignId));
      if (error) {
        if (this.isSupplyTableMissingError(error)) {
          this.suppliesTableMissing = true;
          return { ok: false, reason: 'missing_table', error };
        }
        return { ok: false, reason: 'error', error };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: 'exception', error: err };
    }
  },

  async syncSuppliesNow() {
    if (!this.isOnline) {
      this.showLiveToast('⚠️ Thiết bị đang ngoại tuyến (Offline). Dữ liệu vẫn an toàn trên máy.');
      return;
    }
    const dataStore = this.getDataStore();
    if (!dataStore || !dataStore.data) {
      this.showLiveToast('⚠️ Kho dữ liệu chưa sẵn sàng, vui lòng tải lại trang.');
      return;
    }
    dataStore.ensureSupplyData();
    this.showLiveToast('🔄 Đang đồng bộ số liệu cấp phát vật tư với Supabase...');
    const pullRes = await this.pullSupplyCampaigns(true);
    if (!pullRes.ok && pullRes.reason === 'missing_table') {
      this.showLiveToast('⚠️ Bảng supply_campaigns chưa được tạo trên Supabase. Vui lòng chạy SQL tạo bảng trước.');
      return;
    }
    const pushRes = await this.pushSuppliesToCloud(dataStore.data.supply_campaigns || [], true);
    if (!pushRes.ok && pushRes.reason !== 'missing_table') {
      const errDetail = pushRes.error ? ` (${pushRes.error.code || pushRes.reason}: ${pushRes.error.message || ''})` : '';
      this.showLiveToast(`⚠️ Đồng bộ chưa hoàn tất${errDetail}. Dữ liệu vẫn an toàn trên máy.`);
    }
  },

  isGisTableMissingError(error) {
    if (!error) return false;
    const msg = String(error.message || '');
    return error.code === '42P01' || error.code === 'PGRST205' ||
      /gis_zones|gis_user_state|schema cache|does not exist/i.test(msg);
  },

  getCurrentUsername() {
    const auth = (typeof AgriAuth !== 'undefined' && AgriAuth) || (typeof window !== 'undefined' && window.AgriAuth);
    if (auth && typeof auth.isLoggedIn === 'function' && auth.isLoggedIn() && auth.currentUser && auth.currentUser.username) {
      return String(auth.currentUser.username).trim();
    }
    return null;
  },

  async pullGisZones(isSilent = false) {
    const client = window.supabaseClient || (window.SupabaseConfig && SupabaseConfig.getClient());
    const dataStore = this.getDataStore();
    if (!client || !this.isOnline || !dataStore) return { ok: false, reason: 'offline' };

    try {
      const { data: remoteRows, error } = await client
        .from('gis_zones')
        .select('*');

      if (error) {
        if (this.isGisTableMissingError(error)) {
          this.gisTableMissing = true;
          if (!isSilent) {
            console.warn('⚠️ [AgriSync] Bảng "gis_zones" chưa được tạo trên Supabase. Giữ nguyên bản đồ cục bộ.');
          }
          return { ok: false, reason: 'missing_table', error };
        }
        console.warn('⚠️ [AgriSync] Lỗi kéo gis_zones từ Supabase:', error.message);
        return { ok: false, reason: 'error', error };
      }

      this.gisTableMissing = false;
      const rows = Array.isArray(remoteRows) ? remoteRows : [];
      const result = dataStore.mergeGisZones(rows);

      if (result.changedLocal) {
        if (window.AgriMap && typeof window.AgriMap.refreshFromDataStore === 'function') {
          window.AgriMap.refreshFromDataStore();
        }
        if (window.AgriPlots && typeof window.AgriPlots.render === 'function') window.AgriPlots.render();
        if (window.AgriFarmers && typeof window.AgriFarmers.render === 'function') window.AgriFarmers.render();
        if (window.AgriAnalytics && typeof window.AgriAnalytics.render === 'function') window.AgriAnalytics.render();
        if (!isSilent && result.updatedZones.length > 0) {
          this.showLiveToast(`🗺️ [Realtime] Đã đồng bộ ${result.updatedZones.length} xứ đồng từ đám mây!`);
        }
      }

      return { ok: true, changedLocal: result.changedLocal, updatedZones: result.updatedZones, remoteCount: rows.length };
    } catch (err) {
      console.warn('⚠️ [AgriSync] pullGisZones exception:', err);
      return { ok: false, reason: 'exception', error: err };
    }
  },

  async pushGisZonesToCloud(zoneRecords, isManual = false) {
    const client = window.supabaseClient || (window.SupabaseConfig && SupabaseConfig.getClient());
    if (!client || !this.isOnline) {
      if (isManual) this.showLiveToast('⚠️ Thiết bị đang ngoại tuyến (Offline). Thay đổi bản đồ đã lưu an toàn trên máy.');
      return { ok: false, reason: 'offline' };
    }
    const list = Array.isArray(zoneRecords) ? zoneRecords.filter(r => r && r.id) : [];
    if (!list.length) return { ok: true, count: 0 };

    try {
      const payload = list.map(r => ({
        id: String(r.id),
        name: String(r.name || 'Chưa đặt tên'),
        properties: (r.properties && typeof r.properties === 'object') ? r.properties : {},
        geometry: (r.geometry && typeof r.geometry === 'object') ? r.geometry : { type: 'Polygon', coordinates: [] },
        plots: Array.isArray(r.plots) ? r.plots : [],
        is_deleted: Boolean(r.is_deleted),
        updated_by: r.updated_by || 'Hệ thống',
        updated_at: r.updated_at || new Date().toISOString()
      }));

      const { error } = await client
        .from('gis_zones')
        .upsert(payload, { onConflict: 'id' });

      if (error) {
        if (this.isGisTableMissingError(error)) {
          this.gisTableMissing = true;
          if (isManual) {
            this.showLiveToast('⚠️ Chưa tạo bảng gis_zones trên Supabase! Hãy chạy SQL tạo bảng trước.');
          }
          return { ok: false, reason: 'missing_table', error };
        }
        console.warn('⚠️ [AgriSync] Lỗi đẩy gis_zones lên Supabase:', error.message);
        return { ok: false, reason: 'error', error };
      }

      this.gisTableMissing = false;
      console.log(`✅ [AgriSync] Đã đẩy ${payload.length} xứ đồng GIS lên Supabase Cloud!`);
      if (isManual) {
        this.showLiveToast(`☁️ Đã đồng bộ bản đồ (${payload.length} xứ đồng thay đổi) lên Supabase!`);
      }
      return { ok: true, count: payload.length };
    } catch (err) {
      console.warn('⚠️ [AgriSync] pushGisZonesToCloud exception:', err);
      return { ok: false, reason: 'exception', error: err };
    }
  },

  handleRemoteGisZoneChange(payload) {
    const dataStore = this.getDataStore();
    if (!dataStore) return;
    const { eventType, new: newRec } = payload || {};
    if ((eventType === 'INSERT' || eventType === 'UPDATE') && newRec && newRec.id) {
      const result = dataStore.mergeGisZones([newRec]);
      if (result.changedLocal) {
        if (window.AgriMap && typeof window.AgriMap.refreshFromDataStore === 'function') {
          window.AgriMap.refreshFromDataStore();
        }
        if (window.AgriPlots && typeof window.AgriPlots.render === 'function') window.AgriPlots.render();
        if (window.AgriFarmers && typeof window.AgriFarmers.render === 'function') window.AgriFarmers.render();
        if (window.AgriAnalytics && typeof window.AgriAnalytics.render === 'function') window.AgriAnalytics.render();
        const actor = newRec.updated_by || 'Thiết bị khác';
        if (newRec.is_deleted) {
          this.showLiveToast(`🗑️ [Realtime] ${actor} đã xóa vùng "${newRec.name}"`);
        } else {
          this.showLiveToast(`🗺️ [Realtime] ${actor} vừa cập nhật vùng "${newRec.name}"!`);
        }
      }
    }
  },

  async pullGisUserState(isSilent = false) {
    const client = window.supabaseClient || (window.SupabaseConfig && SupabaseConfig.getClient());
    const username = this.getCurrentUsername();
    if (!client || !this.isOnline || !username) return { ok: false, reason: 'no_user' };

    try {
      const { data, error } = await client
        .from('gis_user_state')
        .select('*')
        .eq('username', username)
        .maybeSingle();

      if (error) {
        if (this.isGisTableMissingError(error)) {
          this.gisUserStateTableMissing = true;
          return { ok: false, reason: 'missing_table', error };
        }
        console.warn('⚠️ [AgriSync] Lỗi kéo gis_user_state:', error.message);
        return { ok: false, reason: 'error', error };
      }

      this.gisUserStateTableMissing = false;
      if (!data) return { ok: true, applied: false };

      const remoteTs = Date.parse(data.updated_at || '') || 0;
      if (data.device_id === this.deviceId) return { ok: true, applied: false };
      if (remoteTs <= this.lastAppliedGisUserStateAt && isSilent) return { ok: true, applied: false };

      this.lastAppliedGisUserStateAt = Math.max(this.lastAppliedGisUserStateAt, remoteTs);
      if (window.AgriMap && typeof window.AgriMap.applyRemoteUserState === 'function') {
        window.AgriMap.applyRemoteUserState(data);
        if (!isSilent) {
          this.showLiveToast(`🗺️ [Realtime] Đã đồng bộ góc nhìn & lớp bản đồ của @${username}!`);
        }
      }
      return { ok: true, applied: true, data };
    } catch (err) {
      console.warn('⚠️ [AgriSync] pullGisUserState exception:', err);
      return { ok: false, reason: 'exception', error: err };
    }
  },

  async pushGisUserState(stateObj) {
    const username = this.getCurrentUsername();
    if (!username || !stateObj) return { ok: false, reason: 'no_user' };

    const record = {
      username,
      basemap: stateObj.basemap || 'google_hybrid',
      filter_type: stateObj.filter_type || 'all',
      show_landmarks: stateObj.show_landmarks !== undefined ? Boolean(stateObj.show_landmarks) : true,
      show_zone_labels: stateObj.show_zone_labels !== undefined ? Boolean(stateObj.show_zone_labels) : true,
      show_parcel_labels: stateObj.show_parcel_labels !== undefined ? Boolean(stateObj.show_parcel_labels) : true,
      pinned_zones: Array.isArray(stateObj.pinned_zones) ? stateObj.pinned_zones : [],
      last_view: (stateObj.last_view && typeof stateObj.last_view === 'object') ? stateObj.last_view : {},
      device_id: this.deviceId,
      updated_at: new Date().toISOString()
    };

    // Ultra-fast P2P Broadcast to other devices signed in with same account
    if (this.supabaseChannel && this.isSupabaseSubscribed) {
      try {
        this.supabaseChannel.send({
          type: 'broadcast',
          event: 'agrigis_sync_packet',
          payload: {
            id: 'evt_gis_state_' + Date.now(),
            type: 'GIS_USER_STATE_UPDATED',
            payload: record,
            sender: username,
            timestamp: Date.now()
          }
        });
      } catch (e) {}
    }

    const client = window.supabaseClient || (window.SupabaseConfig && SupabaseConfig.getClient());
    if (!client || !this.isOnline) return { ok: false, reason: 'offline' };

    try {
      const { error } = await client
        .from('gis_user_state')
        .upsert(record, { onConflict: 'username' });

      if (error) {
        if (this.isGisTableMissingError(error)) {
          this.gisUserStateTableMissing = true;
          return { ok: false, reason: 'missing_table', error };
        }
        console.warn('⚠️ [AgriSync] Lỗi lưu gis_user_state:', error.message);
        return { ok: false, reason: 'error', error };
      }

      this.gisUserStateTableMissing = false;
      this.lastAppliedGisUserStateAt = Date.parse(record.updated_at) || Date.now();
      return { ok: true, record };
    } catch (err) {
      return { ok: false, reason: 'exception', error: err };
    }
  },

  handleRemoteGisUserStateChange(payload) {
    const newRec = payload && payload.new;
    const username = this.getCurrentUsername();
    if (!newRec || !username) return;
    if (newRec.username !== username) return;
    if (newRec.device_id && newRec.device_id === this.deviceId) return;

    const remoteTs = Date.parse(newRec.updated_at || '') || 0;
    if (remoteTs && remoteTs <= this.lastAppliedGisUserStateAt) return;
    this.lastAppliedGisUserStateAt = Math.max(this.lastAppliedGisUserStateAt, remoteTs);

    if (window.AgriMap && typeof window.AgriMap.applyRemoteUserState === 'function') {
      window.AgriMap.applyRemoteUserState(newRec);
    }
  },

  async syncGisNow() {
    if (!this.isOnline) {
      this.showLiveToast('⚠️ Thiết bị đang ngoại tuyến (Offline). Dữ liệu bản đồ vẫn an toàn trên máy.');
      return;
    }
    const dataStore = this.getDataStore();
    if (!dataStore) {
      this.showLiveToast('⚠️ Kho dữ liệu bản đồ chưa sẵn sàng, vui lòng tải lại trang.');
      return;
    }

    this.showLiveToast('🔄 Đang đồng bộ Bản Đồ GIS với Supabase...');
    const pullZonesRes = await this.pullGisZones(true);
    if (!pullZonesRes.ok && pullZonesRes.reason === 'missing_table') {
      this.showLiveToast('⚠️ Chưa tạo bảng gis_zones trên Supabase! Hãy chạy SQL tạo bảng trước.');
      return;
    }

    const dirtyRecords = typeof dataStore.getDirtyGisZoneRecords === 'function'
      ? dataStore.getDirtyGisZoneRecords()
      : [];
    let pushedCount = 0;
    if (dirtyRecords.length > 0) {
      const pushRes = await this.pushGisZonesToCloud(dirtyRecords, false);
      if (!pushRes.ok && pushRes.reason !== 'missing_table') {
        const errDetail = pushRes.error ? ` (${pushRes.error.code || pushRes.reason}: ${pushRes.error.message || ''})` : '';
        this.showLiveToast(`⚠️ Đồng bộ bản đồ chưa hoàn tất${errDetail}. Dữ liệu vẫn an toàn trên máy.`);
        return;
      }
      pushedCount = pushRes.count || 0;
    }

    await this.pullGisUserState(true);
    if (window.AgriMap && typeof window.AgriMap.captureUserState === 'function') {
      const state = window.AgriMap.captureUserState();
      if (state) await this.pushGisUserState(state);
    }

    this.showLiveToast(`☁️ Đã đồng bộ bản đồ thành công! (Đẩy: ${pushedCount} vùng, Kéo: ${pullZonesRes.updatedZones?.length || 0} vùng)`);
  },

  handleRemoteSupplyChange(payload) {
    const dataStore = this.getDataStore();
    if (!dataStore || !dataStore.data) return;
    dataStore.ensureSupplyData();
    const { eventType, new: newRec, old: oldRec } = payload || {};

    if (eventType === 'INSERT' || eventType === 'UPDATE') {
      if (!newRec || !newRec.id) return;
      const localList = dataStore.data.supply_campaigns || [];
      const result = dataStore.mergeSupplyCampaigns(localList, [newRec]);
      if (result.changedLocal) {
        dataStore.data.supply_campaigns = result.campaigns;
        dataStore.saveCustomRawData();
        dataStore.persist();
        if (window.AgriSupplies && typeof window.AgriSupplies.render === 'function') {
          window.AgriSupplies.render();
        }
        this.showLiveToast('📦 [Realtime] Số liệu cấp phát vật tư vừa được cập nhật!');
      }
    } else if (eventType === 'DELETE') {
      if (!oldRec || !oldRec.id) return;
      dataStore.data.supply_campaigns = (dataStore.data.supply_campaigns || []).filter(c => c.id !== oldRec.id);
      dataStore.saveCustomRawData();
      dataStore.persist();
      if (window.AgriSupplies && typeof window.AgriSupplies.render === 'function') {
        window.AgriSupplies.render();
      }
    }
  },

  // ---------------------------------------------------------------------------
  // 4. XỬ LÝ SỰ KIỆN POSTGRES TỪ ĐÁM MÂY (REMOTE CHANGES)
  // ---------------------------------------------------------------------------
  handleRemotePurchasingChange(payload) {
    if (!window.AgriData || !AgriData.data) return;
    if (!AgriData.data.purchasing_sessions) AgriData.data.purchasing_sessions = [];

    const { eventType, new: newRec, old: oldRec } = payload;

    if (eventType === 'INSERT' || eventType === 'UPDATE') {
      if (!newRec) return;

      const formatted = {
        id: newRec.id,
        stt: newRec.stt || (AgriData.data.purchasing_sessions.length + 1),
        ngay_can: (newRec.created_datetime || newRec.created_at || '').replace('T', ' ').substring(0, 19),
        ho_sx: newRec.farmer_name || newRec.ho_sx || 'Hộ nông dân',
        dia_chi: newRec.farmer_address || newRec.dia_chi || '',
        dien_thoai: newRec.farmer_phone || newRec.dien_thoai || '',
        xu_dong: newRec.xu_dong || '',
        can_bo_can: newRec.can_bo_can || 'Cán bộ cân',
        xe_nhan: newRec.xe_nhan || 'Xe nhận',
        loai_giong: newRec.loai_giong || 'J02',
        chi_tiet_can: Array.isArray(newRec.batches_json) ? newRec.batches_json : (newRec.chi_tiet_can || []),
        tong_so_bao: Number(newRec.tong_so_bao || 0),
        luong_tuoi_kg: Number(newRec.luong_tuoi_kg || 0),
        ty_le_tru_pct: newRec.tru_do_am_pct != null ? Number(newRec.tru_do_am_pct) : 12,
        luong_kho_kg: Number(newRec.luong_kho_kg || 0),
        don_gia_kg: Number(newRec.don_gia_kg || 8500),
        thanh_tien: Number(newRec.thanh_tien || 0),
        ghi_chu: newRec.note || newRec.ghi_chu || ''
      };

      const idx = AgriData.data.purchasing_sessions.findIndex(s => s.id === formatted.id);
      if (idx >= 0) {
        AgriData.data.purchasing_sessions[idx] = formatted;
      } else {
        AgriData.data.purchasing_sessions.unshift(formatted);
      }

      AgriData.saveCustomRawData();

      if (window.AgriPurchasing) {
        AgriPurchasing.filterSessions();
        AgriPurchasing.populateFilterDropdowns();
      }
      if (window.AgriAnalytics) {
        AgriAnalytics.renderKPIs();
      }

      this.showLiveToast(`🌾 [Realtime] Phiên cân mới của hộ "${formatted.ho_sx}" (${formatted.luong_tuoi_kg} kg) vừa được lưu!`);

    } else if (eventType === 'DELETE') {
      if (!oldRec || !oldRec.id) return;
      AgriData.data.purchasing_sessions = AgriData.data.purchasing_sessions.filter(s => s.id !== oldRec.id);
      AgriData.saveCustomRawData();

      if (window.AgriPurchasing) AgriPurchasing.filterSessions();
      if (window.AgriAnalytics) AgriAnalytics.renderKPIs();
      this.showLiveToast(`🗑️ [Realtime] Một phiên cân vừa được xóa.`);
    }
  },

  handleRemotePlotChange(payload) {
    if (!window.AgriData || !AgriData.data || !AgriData.data.plots) return;
    const { eventType, new: newRec } = payload;

    if (eventType === 'INSERT' || eventType === 'UPDATE') {
      if (!newRec) return;
      const idx = AgriData.data.plots.findIndex(p => p.id === newRec.id || p.ma_so_thua === newRec.ma_so_thua);
      if (idx >= 0) {
        AgriData.data.plots[idx] = { ...AgriData.data.plots[idx], ...newRec };
      } else {
        AgriData.data.plots.push(newRec);
      }
      AgriData.saveCustomRawData();

      if (window.AgriPlots && window.App.currentTab === 'tab-plots') AgriPlots.renderTable();
      if (window.AgriMap && window.App.currentTab === 'tab-map') AgriMap.loadGeoJSON();
      this.showLiveToast(`📋 [Realtime] Thửa đất ${newRec.ma_so_thua || newRec.id} vừa được cập nhật!`);
    }
  },

  handleRemotePaymentChange(payload) {
    if (!window.AgriData || !AgriData.data) return;
    const { eventType, new: newRec } = payload;
    if (eventType === 'INSERT') {
      if (!AgriData.data.payments) AgriData.data.payments = [];
      AgriData.data.payments.unshift(newRec);
      AgriData.saveCustomRawData();

      if (window.AgriServices && window.App.currentTab === 'tab-services') AgriServices.render();
      if (window.AgriAnalytics) AgriAnalytics.renderKPIs();
      this.showLiveToast(`💰 [Realtime] Khoản thu dịch vụ (${Number(newRec.amount_paid || 0).toLocaleString('vi-VN')} đ) vừa được ghi nhận!`);
    }
  },

  // ---------------------------------------------------------------------------
  // 5. PHÁT SỰ KIỆN VÀ ĐẨY LÊN SUPABASE (BROADCAST & PUSH)
  // ---------------------------------------------------------------------------
  broadcastEvent(eventType, payload) {
    const eventPacket = {
      id: 'evt_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      type: eventType,
      payload,
      sender: AgriAuth.currentUser ? AgriAuth.currentUser.fullname || AgriAuth.currentUser.username : 'Cán bộ cân',
      timestamp: Date.now()
    };

    // 1. Broadcast nội bộ cùng trình duyệt
    if (this.broadcastChannel) {
      try { this.broadcastChannel.postMessage(eventPacket); } catch (e) {}
    }

    // 2. Broadcast tức thì qua Supabase WebSocket tới các thiết bị khác
    if (this.supabaseChannel && this.isSupabaseSubscribed) {
      try {
        this.supabaseChannel.send({
          type: 'broadcast',
          event: 'agrigis_sync_packet',
          payload: eventPacket
        });
      } catch (e) {
        this.broadcastQueue.push(eventPacket);
      }
    } else {
      this.broadcastQueue.push(eventPacket);
    }

    // 3. Đưa vào hàng đợi để ghi trực tiếp vào Supabase Postgres
    this.enqueueSync(eventPacket);
  },

  flushBroadcastQueue() {
    if (!this.supabaseChannel || !this.isSupabaseSubscribed) return;
    while (this.broadcastQueue.length > 0) {
      const pkt = this.broadcastQueue.shift();
      try {
        this.supabaseChannel.send({
          type: 'broadcast',
          event: 'agrigis_sync_packet',
          payload: pkt
        });
      } catch (e) {}
    }
  },

  handleIncomingBroadcast(packet, isLocalBroadcast = true) {
    if (!packet || !packet.type) return;

    if (packet.type === 'PURCHASING_SESSION_SAVED') {
      const s = packet.payload;
      if (s && s.id && AgriData && AgriData.data) {
        if (!AgriData.data.purchasing_sessions) AgriData.data.purchasing_sessions = [];
        const idx = AgriData.data.purchasing_sessions.findIndex(item => item.id === s.id);
        if (idx >= 0) {
          AgriData.data.purchasing_sessions[idx] = s;
        } else {
          AgriData.data.purchasing_sessions.unshift(s);
        }
        AgriData.saveCustomRawData();
      }

      if (window.AgriPurchasing) {
        AgriPurchasing.filterSessions();
        AgriPurchasing.populateFilterDropdowns();
      }
      if (window.AgriAnalytics) AgriAnalytics.renderKPIs();

      if (!isLocalBroadcast) {
        this.showLiveToast(`🌾 [Realtime] Phiên cân mới của hộ "${s.ho_sx || 'Nông dân'}" vừa được đồng bộ tức thì!`);
      }
    } else if (packet.type === 'PURCHASING_SESSION_DELETED') {
      const id = packet.payload?.id;
      if (id && AgriData && AgriData.data && AgriData.data.purchasing_sessions) {
        AgriData.data.purchasing_sessions = AgriData.data.purchasing_sessions.filter(item => item.id !== id);
        AgriData.saveCustomRawData();
        AgriData.persist();
      }
      if (window.AgriPurchasing) {
        AgriPurchasing.populateFilterDropdowns();
        AgriPurchasing.filterSessions();
      }
      if (window.AgriAnalytics) AgriAnalytics.renderKPIs();
    } else if (packet.type === 'PURCHASING_ALL_SESSIONS_CLEARED') {
      if (AgriData && AgriData.data) {
        AgriData.data.purchasing_sessions = [];
        AgriData.saveCustomRawData();
        AgriData.persist();
      }
      if (window.AgriPurchasing) {
        AgriPurchasing.populateFilterDropdowns();
        AgriPurchasing.filterSessions();
      }
      if (window.AgriAnalytics) AgriAnalytics.renderKPIs();
      if (!isLocalBroadcast) {
        this.showLiveToast('🗑️ [Realtime] Toàn bộ dữ liệu thu mua vừa được làm sạch từ thiết bị khác.');
      }
    } else if (packet.type === 'ZONE_UPDATED') {
      const { zoneRecord, zoneName, geoJson, plots } = packet.payload || {};
      const dataStore = this.getDataStore();
      if (zoneRecord && dataStore && typeof dataStore.mergeGisZones === 'function') {
        dataStore.mergeGisZones([zoneRecord]);
      } else {
        if (geoJson && dataStore) {
          dataStore.geoJson = geoJson;
          localStorage.setItem('agrigis_custom_geojson', JSON.stringify(geoJson));
        }
        if (zoneName && Array.isArray(plots) && dataStore && dataStore.data) {
          const otherPlots = dataStore.data.plots.filter(p => p.xu_dong.toLowerCase().trim() !== zoneName.toLowerCase().trim());
          dataStore.data.plots = [...otherPlots, ...plots];
          dataStore.recalculateFarmers();
          dataStore.recalculateZones();
          dataStore.recalculateKPIs();
          dataStore.saveCustomRawData();
        }
      }

      // Re-render GIS Map & UI everywhere (preserving user zoom/viewport)
      if (window.AgriMap && typeof window.AgriMap.refreshFromDataStore === 'function') {
        window.AgriMap.refreshFromDataStore();
      } else if (window.AgriMap) {
        window.AgriMap.renderGeoJSON();
        window.AgriMap.renderZoneLabels();
      }
      if (window.AgriPlots && typeof window.AgriPlots.render === 'function') window.AgriPlots.render();
      if (window.AgriFarmers && typeof window.AgriFarmers.render === 'function') window.AgriFarmers.render();
      if (window.AgriAnalytics && typeof window.AgriAnalytics.render === 'function') window.AgriAnalytics.render();

      if (!isLocalBroadcast) {
        const actor = zoneRecord?.updated_by || packet.sender || 'thiết bị khác';
        this.showLiveToast(`🗺️ [Realtime] ${actor} vừa cập nhật vùng "${zoneName || zoneRecord?.name || 'Mới'}"!`);
      }
    } else if (packet.type === 'ZONE_DELETED') {
      const { zoneRecord, zoneName, geoJson } = packet.payload || {};
      const dataStore = this.getDataStore();
      if (zoneRecord && dataStore && typeof dataStore.mergeGisZones === 'function') {
        dataStore.mergeGisZones([{ ...zoneRecord, is_deleted: true }]);
      } else {
        if (geoJson && dataStore) {
          dataStore.geoJson = geoJson;
          localStorage.setItem('agrigis_custom_geojson', JSON.stringify(geoJson));
        }
        if (zoneName && dataStore && dataStore.data) {
          dataStore.data.plots = dataStore.data.plots.filter(p => p.xu_dong.toLowerCase().trim() !== zoneName.toLowerCase().trim());
          dataStore.recalculateFarmers();
          dataStore.recalculateZones();
          dataStore.recalculateKPIs();
          dataStore.saveCustomRawData();
        }
      }

      if (window.AgriMap && typeof window.AgriMap.refreshFromDataStore === 'function') {
        window.AgriMap.refreshFromDataStore();
      } else if (window.AgriMap) {
        window.AgriMap.renderGeoJSON();
        window.AgriMap.renderZoneLabels();
      }
      if (window.AgriPlots && typeof window.AgriPlots.render === 'function') window.AgriPlots.render();
      if (window.AgriFarmers && typeof window.AgriFarmers.render === 'function') window.AgriFarmers.render();
      if (window.AgriAnalytics && typeof window.AgriAnalytics.render === 'function') window.AgriAnalytics.render();

      if (!isLocalBroadcast) {
        this.showLiveToast(`🗑️ [Realtime] Xứ đồng "${zoneName || zoneRecord?.name}" đã bị xóa khỏi hệ thống.`);
      }
    } else if (packet.type === 'GIS_ZONES_BATCH_UPDATED') {
      const { zoneRecords } = packet.payload || {};
      const dataStore = this.getDataStore();
      if (Array.isArray(zoneRecords) && dataStore && typeof dataStore.mergeGisZones === 'function') {
        const res = dataStore.mergeGisZones(zoneRecords);
        if (res.changedLocal) {
          if (window.AgriMap && typeof window.AgriMap.refreshFromDataStore === 'function') {
            window.AgriMap.refreshFromDataStore();
          }
          if (window.AgriPlots && typeof window.AgriPlots.render === 'function') window.AgriPlots.render();
          if (window.AgriFarmers && typeof window.AgriFarmers.render === 'function') window.AgriFarmers.render();
          if (window.AgriAnalytics && typeof window.AgriAnalytics.render === 'function') window.AgriAnalytics.render();
          if (!isLocalBroadcast) {
            this.showLiveToast(`🗺️ [Realtime] Đã nhập & đồng bộ ${zoneRecords.length} vùng sản xuất mới!`);
          }
        }
      }
    } else if (packet.type === 'GIS_USER_STATE_UPDATED') {
      const rec = packet.payload;
      const username = this.getCurrentUsername();
      if (rec && username && rec.username === username && rec.device_id !== this.deviceId) {
        const remoteTs = Date.parse(rec.updated_at || '') || 0;
        if (!remoteTs || remoteTs > this.lastAppliedGisUserStateAt) {
          this.lastAppliedGisUserStateAt = Math.max(this.lastAppliedGisUserStateAt, remoteTs);
          if (window.AgriMap && typeof window.AgriMap.applyRemoteUserState === 'function') {
            window.AgriMap.applyRemoteUserState(rec);
          }
        }
      }
    } else if (packet.type === 'PLOT_UPDATED') {
      if (window.AgriPlots && window.App && window.App.currentTab === 'tab-plots') window.AgriPlots.renderTable();
      if (window.AgriMap) {
        if (typeof window.AgriMap.refreshFromDataStore === 'function') {
          window.AgriMap.refreshFromDataStore();
        } else if (typeof window.AgriMap.renderGeoJSON === 'function') {
          window.AgriMap.renderGeoJSON(window.AgriMap.currentFilterType || 'all');
        }
      }
    } else if (packet.type === 'PAYMENT_UPDATED') {
      if (window.AgriServices && window.App.currentTab === 'tab-services') AgriServices.render();
      if (window.AgriAnalytics) AgriAnalytics.renderKPIs();
    } else if (packet.type === 'SUPPLIES_UPDATED') {
      const campaigns = packet.payload?.supply_campaigns;
      const dataStore = this.getDataStore();
      if (Array.isArray(campaigns) && dataStore && dataStore.data) {
        dataStore.ensureSupplyData();
        const result = dataStore.mergeSupplyCampaigns(dataStore.data.supply_campaigns || [], campaigns);
        if (result.changedLocal) {
          dataStore.data.supply_campaigns = result.campaigns;
          dataStore.saveCustomRawData();
          dataStore.persist();
          if (window.AgriSupplies && typeof window.AgriSupplies.render === 'function') {
            window.AgriSupplies.render();
          }
          if (!isLocalBroadcast) {
            this.showLiveToast('📦 [Realtime] Dữ liệu cấp phát vật tư vừa được đồng bộ!');
          }
        }
      }
    } else if (packet.type === 'SUPPLY_CAMPAIGN_DELETED') {
      const delId = packet.payload?.id;
      const dataStore = this.getDataStore();
      if (delId && dataStore && dataStore.data) {
        dataStore.data.supply_campaigns = (dataStore.data.supply_campaigns || []).filter(c => c.id !== delId);
        dataStore.saveCustomRawData();
        dataStore.persist();
        if (window.AgriSupplies && typeof window.AgriSupplies.render === 'function') {
          window.AgriSupplies.render();
        }
      }
    } else if (packet.type === 'REQUEST_FULL_SYSTEM_STATE') {
      // Thiết bị khác đang mở và yêu cầu đồng bộ trạng thái mới nhất
      if (window.AgriAuth && AgriAuth.users && AgriAuth.users.length > 0) {
        const dataStore = this.getDataStore();
        this.broadcastEvent('RESPONSE_FULL_SYSTEM_STATE', {
          users: AgriAuth.users,
          pendingUsers: AgriAuth.pendingUsers || [],
          permissions: AgriAuth.permissions || {},
          seasons: window.AgriAdmin ? AgriAdmin.seasons : null,
          ricePrices: window.AgriAdmin ? AgriAdmin.ricePrices : null,
          purchasing_sessions: (dataStore && dataStore.data) ? dataStore.data.purchasing_sessions : [],
          supply_campaigns: (dataStore && dataStore.data) ? dataStore.data.supply_campaigns : []
        });
      }
    } else if (packet.type === 'RESPONSE_FULL_SYSTEM_STATE') {
      const { users, pendingUsers, permissions, seasons, ricePrices, purchasing_sessions, supply_campaigns } = packet.payload || {};
      const dataStore = this.getDataStore();
      let changed = false;

      // 1. Đồng bộ Thành Viên Cán Bộ
      if (Array.isArray(users) && users.length > 0 && window.AgriAuth) {
        if (!AgriAuth.users || users.length >= AgriAuth.users.length) {
          AgriAuth.users = users;
          AgriAuth.saveUsers(false);
          changed = true;
        }
      }

      // 2. Đồng bộ Hồ sơ Đăng ký chờ duyệt
      if (Array.isArray(pendingUsers) && window.AgriAuth) {
        AgriAuth.pendingUsers = pendingUsers;
        AgriAuth.savePendingUsers(false);
        changed = true;
      }

      // 3. Đồng bộ Ma trận Phân quyền RBAC
      if (permissions && typeof permissions === 'object' && window.AgriAuth) {
        AgriAuth.permissions = permissions;
        AgriAuth.savePermissions(false);
        AgriAuth.applyRoleRestrictions();
        changed = true;
      }

      // 4. Đồng bộ Niên vụ & Biểu giá
      if (Array.isArray(seasons) && window.AgriAdmin) {
        AgriAdmin.seasons = seasons;
        if (ricePrices) AgriAdmin.ricePrices = ricePrices;
        AgriAdmin.saveSeasons(false);
        changed = true;
      }

      // 5. Đồng bộ Phiên cân Thu mua lúa
      if (Array.isArray(purchasing_sessions) && dataStore && dataStore.data) {
        dataStore.data.purchasing_sessions = purchasing_sessions;
        dataStore.saveCustomRawData();
        dataStore.persist();
        if (window.AgriPurchasing) {
          AgriPurchasing.populateFilterDropdowns();
          AgriPurchasing.filterSessions();
        }
        if (window.AgriAnalytics) AgriAnalytics.renderKPIs();
      }

      // 6. Hợp nhất an toàn Đợt cấp phát vật tư (KHÔNG ghi đè dữ liệu máy đã chấm!)
      if (Array.isArray(supply_campaigns) && dataStore && dataStore.data) {
        dataStore.ensureSupplyData();
        const mergeRes = dataStore.mergeSupplyCampaigns(dataStore.data.supply_campaigns || [], supply_campaigns);
        if (mergeRes.changedLocal) {
          dataStore.data.supply_campaigns = mergeRes.campaigns;
          dataStore.saveCustomRawData();
          dataStore.persist();
          if (window.AgriSupplies && typeof window.AgriSupplies.render === 'function') {
            window.AgriSupplies.render();
          }
        }
      }

      if (changed) {
        if (window.AgriAdmin) AgriAdmin.render();
        if (window.AgriAuth) AgriAuth.updateUserUI();
        console.log('✅ [AgriSync] Đã nhận và đồng bộ toàn diện trạng thái hệ thống từ máy trạm khác!');
      }
    } else if (packet.type === 'AGRIGIS_USERS_UPDATED') {
      const users = packet.payload?.users;
      if (Array.isArray(users) && users.length > 0 && window.AgriAuth) {
        AgriAuth.users = users;
        AgriAuth.saveUsers(false);
        if (window.AgriAdmin) {
          AgriAdmin.renderKPIsRibbon();
          AgriAdmin.renderUsersTable();
        }
        AgriAuth.updateUserUI();
        if (!isLocalBroadcast) {
          this.showLiveToast('👤 [Realtime] Danh sách thành viên cán bộ vừa được đồng bộ!');
        }
      }
    } else if (packet.type === 'AGRIGIS_PENDING_USERS_UPDATED') {
      const pending = packet.payload?.pendingUsers;
      if (Array.isArray(pending) && window.AgriAuth) {
        const isChanged = JSON.stringify(AgriAuth.pendingUsers || []) !== JSON.stringify(pending);
        if (isChanged) {
          AgriAuth.pendingUsers = pending;
          AgriAuth.savePendingUsers(false);
          if (window.AgriAdmin) {
            AgriAdmin.renderPendingApprovalsTable();
            AgriAdmin.updatePendingCountBadges();
          }
          if (!isLocalBroadcast) {
            this.showLiveToast('📋 [Realtime] Danh sách hồ sơ chờ duyệt vừa được cập nhật!');
          }
        }
      }
    } else if (packet.type === 'AGRIGIS_PERMISSIONS_UPDATED') {
      const perms = packet.payload?.permissions;
      if (perms && window.AgriAuth) {
        AgriAuth.permissions = perms;
        AgriAuth.savePermissions(false);
        AgriAuth.applyRoleRestrictions();
        if (window.AgriAdmin) {
          AgriAdmin.renderRBACMatrix();
          AgriAdmin.renderKPIsRibbon();
        }
        if (!isLocalBroadcast) {
          this.showLiveToast('🛡️ [Realtime] Ma trận phân quyền RBAC vừa được cập nhật!');
        }
      }
    } else if (packet.type === 'AGRIGIS_SEASONS_UPDATED') {
      const { seasons, ricePrices } = packet.payload || {};
      if (Array.isArray(seasons) && window.AgriAdmin) {
        AgriAdmin.seasons = seasons;
        if (ricePrices) AgriAdmin.ricePrices = ricePrices;
        AgriAdmin.saveSeasons(false);
        AgriAdmin.renderSeasonSettings();
        AgriAdmin.renderRicePriceSettings();
        if (!isLocalBroadcast) {
          this.showLiveToast('🌾 [Realtime] Biểu giá niên vụ đã được cập nhật!');
        }
      }
    } else if (packet.type === 'AGRIGIS_AUDIT_LOG_ADDED') {
      const log = packet.payload?.log;
      if (log && window.AgriAuth) {
        const exists = (AgriAuth.logs || []).some(l => l.id === log.id);
        if (!exists) {
          if (!AgriAuth.logs) AgriAuth.logs = [];
          AgriAuth.logs.unshift(log);
          if (AgriAuth.logs.length > 500) AgriAuth.logs.pop();
          AgriAuth.saveLogs(false);
          if (window.AgriAdmin) AgriAdmin.renderAuditTable();
        }
      }
    }
  },

  // ---------------------------------------------------------------------------
  // 6. HÀNG ĐỢI ĐỒNG BỘ NGOẠI TUYẾN (OFFLINE-FIRST SYNC QUEUE)
  // ---------------------------------------------------------------------------
  enqueueSync(packet) {
    this.syncQueue.push(packet);
    this.saveSyncQueue();

    if (this.isOnline) {
      this.processSyncQueue();
    }
  },

  async processSyncQueue() {
    if (this.syncQueue.length === 0) {
      this.updateStatusBadge('online');
      return;
    }

    this.updateStatusBadge('syncing');
    const client = window.supabaseClient || (window.SupabaseConfig && SupabaseConfig.getClient());

    if (!client || !this.isOnline) {
      this.updateStatusBadge('offline');
      return;
    }

    const itemsToProcess = [...this.syncQueue];
    const remainingItems = [];
    let shouldPushLatestSupplies = false;
    let latestSuppliesItem = null;

    for (const item of itemsToProcess) {
      try {
        if (item.type === 'PURCHASING_SESSION_SAVED') {
          const s = item.payload;
          const { error } = await client.from('purchasing_sessions').upsert({
            id: s.id,
            stt: Number(s.stt) || 1,
            farmer_name: s.ho_sx,
            farmer_phone: s.dien_thoai || null,
            farmer_address: s.dia_chi || null,
            xu_dong: s.xu_dong || 'Chưa xác định',
            loai_giong: s.loai_giong || 'J02',
            can_bo_can: s.can_bo_can || 'Cán bộ cân',
            xe_nhan: s.xe_nhan || null,
            created_datetime: s.ngay_can || new Date().toISOString(),
            tong_so_bao: Number(s.tong_so_bao) || 0,
            luong_tuoi_kg: Number(s.luong_tuoi_kg) || 0,
            tru_do_am_pct: s.ty_le_tru_pct != null ? Number(s.ty_le_tru_pct) : 12.0,
            luong_kho_kg: Number(s.luong_kho_kg) || 0,
            don_gia_kg: Number(s.don_gia_kg) || 8500,
            thanh_tien: Number(s.thanh_tien) || 0,
            note: s.ghi_chu || null,
            batches_json: s.chi_tiet_can || []
          });

          if (error) {
            console.warn('⚠️ [AgriSync] Lỗi đẩy phiên cân lên Supabase:', error.message);
            // Nếu lỗi do mạng tạm thời, giữ lại hàng đợi
            if (error.code === 'PGRST301' || error.message.includes('fetch') || error.message.includes('Failed to fetch')) {
              remainingItems.push(item);
            }
          } else {
            console.log('✅ [AgriSync] Đã đẩy phiên cân lên Supabase Cloud:', s.id);
          }
        } else if (item.type === 'SUPPLIES_UPDATED') {
          shouldPushLatestSupplies = true;
          latestSuppliesItem = item;
        } else if (item.type === 'SUPPLY_CAMPAIGN_DELETED') {
          const delId = item.payload?.id;
          if (delId) {
            const delRes = await this.deleteSupplyCampaignFromCloud(delId);
            if (!delRes.ok && delRes.reason !== 'missing_table') {
              const msg = String(delRes.error?.message || '');
              if (delRes.reason === 'offline' || msg.includes('fetch')) {
                remainingItems.push(item);
              }
            }
          }
        } else if (item.type === 'ZONE_UPDATED' || item.type === 'ZONE_DELETED') {
          const zRec = item.payload?.zoneRecord;
          if (zRec && zRec.id) {
            const pushRes = await this.pushGisZonesToCloud([zRec], false);
            if (!pushRes.ok && pushRes.reason !== 'missing_table') {
              const msg = String(pushRes.error?.message || '');
              if (pushRes.reason === 'offline' || msg.includes('fetch') || msg.includes('Failed to fetch')) {
                remainingItems.push(item);
              }
            }
          }
        } else if (item.type === 'GIS_ZONES_BATCH_UPDATED') {
          const zRecs = item.payload?.zoneRecords;
          if (Array.isArray(zRecs) && zRecs.length > 0) {
            const pushRes = await this.pushGisZonesToCloud(zRecs, false);
            if (!pushRes.ok && pushRes.reason !== 'missing_table') {
              const msg = String(pushRes.error?.message || '');
              if (pushRes.reason === 'offline' || msg.includes('fetch') || msg.includes('Failed to fetch')) {
                remainingItems.push(item);
              }
            }
          }
        }
      } catch (err) {
        console.warn('⚠️ [AgriSync] Ngoại lệ khi sync item:', err);
        remainingItems.push(item);
      }
    }

    if (shouldPushLatestSupplies) {
      const dataStore = this.getDataStore();
      const currentCampaigns = (dataStore && dataStore.data && dataStore.data.supply_campaigns) || (latestSuppliesItem?.payload?.supply_campaigns) || [];
      const pushRes = await this.pushSuppliesToCloud(currentCampaigns, false);
      if (!pushRes.ok && pushRes.reason !== 'missing_table') {
        const msg = String(pushRes.error?.message || '');
        if (pushRes.reason === 'offline' || msg.includes('fetch') || msg.includes('Failed to fetch')) {
          remainingItems.push(latestSuppliesItem);
        }
      }
    }

    this.syncQueue = remainingItems;
    this.saveSyncQueue();
    this.updateStatusBadge(this.syncQueue.length > 0 ? 'syncing' : 'online');
  },

  setupBroadcastChannel() {
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.broadcastChannel = new BroadcastChannel('agrigis_realtime_sync');
        this.broadcastChannel.onmessage = (event) => {
          this.handleIncomingBroadcast(event.data, true);
        };
      } catch (e) {}
    }
  },

  setupNetworkListeners() {
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('online', () => {
        this.isOnline = true;
        this.updateStatusBadge('syncing');
        this.setupSupabaseRealtime();
        this.pullCloudData(false);
        this.processSyncQueue();
        if (window.AgriAuth) AgriAuth.logActivity('KẾT NỐI MẠNG', 'Đã kết nối lại Internet. Tự động đồng bộ thời gian thực.');
      });

      window.addEventListener('offline', () => {
        this.isOnline = false;
        this.isSupabaseSubscribed = false;
        this.updateStatusBadge('offline');
        if (window.AgriAuth) AgriAuth.logActivity('MẤT KẾT NỐI', 'Chuyển sang chế độ Cân Lúa Ngoại Tuyến (Offline-First).');
      });
    }
  },

  loadSyncQueue() {
    const saved = localStorage.getItem('agrigis_sync_queue');
    if (saved) {
      try { this.syncQueue = JSON.parse(saved); } catch (e) { this.syncQueue = []; }
    } else {
      this.syncQueue = [];
    }
  },

  saveSyncQueue() {
    localStorage.setItem('agrigis_sync_queue', JSON.stringify(this.syncQueue));
    this.updateStatusBadge();
  },

  // ---------------------------------------------------------------------------
  // 7. HUY HIỆU TRẠNG THÁI REALTIME TRÊN HEADER
  // ---------------------------------------------------------------------------
  updateStatusBadge(overrideState) {
    const badge = document.getElementById('sync-status-badge');
    const dot = document.getElementById('sync-status-dot');
    const label = document.getElementById('sync-status-text');

    if (!badge || !dot || !label) return;

    const state = overrideState || (this.isOnline ? (this.syncQueue.length > 0 ? 'syncing' : 'online') : 'offline');

    if (state === 'online') {
      dot.style.background = '#10b981';
      dot.className = 'status-dot pulse-emerald';
      label.textContent = this.isSupabaseSubscribed ? 'Realtime Live' : 'Đồng bộ Cloud';
      badge.title = 'Hệ thống đang kết nối CSDL Supabase và đồng bộ Realtime hai chiều 100%';
    } else if (state === 'syncing') {
      dot.style.background = '#f59e0b';
      dot.className = 'status-dot spin';
      label.textContent = `Đang đồng bộ (${this.syncQueue.length})...`;
      badge.title = `Đang đồng bộ ${this.syncQueue.length} bản ghi lên máy chủ đám mây...`;
    } else {
      dot.style.background = '#ef4444';
      dot.className = 'status-dot';
      label.textContent = 'Ngoại tuyến (Offline)';
      badge.title = 'Đang mất mạng: Dữ liệu đang được lưu an toàn trên máy và sẽ tự động đẩy lên Supabase khi có mạng lại.';
    }
  },

  showLiveToast(msg) {
    let toast = document.getElementById('agrigis-live-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'agrigis-live-toast';
      toast.className = 'live-sync-toast';
      document.body.appendChild(toast);
    }

    toast.innerHTML = `<i data-lucide="radio"></i> <span>${msg}</span>`;
    if (window.lucide) lucide.createIcons();
    toast.classList.add('show');

    setTimeout(() => {
      toast.classList.remove('show');
    }, 4500);
  }
};

if (typeof window !== 'undefined') {
  window.AgriSync = AgriSync;
}


