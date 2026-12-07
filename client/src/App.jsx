import React, { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { CheckCircle2, AlertCircle, ChevronLeft, GripVertical } from 'lucide-react';
import Header from './components/Header';
import LeftPanel from './components/LeftPanel';
import RightPanel from './components/RightPanel';
import BookingModal from './components/BookingModal';
import PropertyModal from './components/PropertyModal';
import {
  createBooking,
  createProperty,
  deleteBooking,
  deleteProperty,
  fetchState,
  resetDemoData,
  updateBookingStatus,
  updatePropertyNoSql,
  updatePropertySql,
} from './lib/api';

const EMPTY_STATE = {
  connections: { mysql: {}, mongodb: {} },
  sql: { users: [], properties: [], bookings: [], payments: [] },
  nosql: { property_details: [] },
  stitchedProperties: [],
  enrichedBookings: [],
  syncedAt: null,
};

const COLLAPSE_THRESHOLD_PX = 140;

function getDefaultInspectorWidth() {
  if (typeof window === 'undefined') return 520;
  return Math.max(360, Math.min(540, Math.round(window.innerWidth * 0.42)));
}

export default function App() {
  const [dbState, setDbState] = useState(EMPTY_STATE);
  const [latestTrace, setLatestTrace] = useState(null);
  const [traceHistory, setTraceHistory] = useState([]);
  const [highlights, setHighlights] = useState({ sql: {}, nosql: {} });
  const [socketConnected, setSocketConnected] = useState(false);

  const [activeTab, setActiveTab] = useState('properties');
  const [selectedNoSqlPropId, setSelectedNoSqlPropId] = useState(1);
  const [bookingModalProp, setBookingModalProp] = useState(null);
  const [propertyModal, setPropertyModal] = useState(null);
  const [isBusy, setIsBusy] = useState(false);
  const [toast, setToast] = useState(null);

  // Resizable & collapsible Status DB panel state
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [inspectorWidthPx, setInspectorWidthPx] = useState(getDefaultInspectorWidth);
  const [isDragging, setIsDragging] = useState(false);
  const [willCollapse, setWillCollapse] = useState(false);

  const mainRef = useRef(null);
  const lastOpenWidthRef = useRef(getDefaultInspectorWidth());
  const cleanupDragRef = useRef(null);
  const lastTraceIdRef = useRef(null);
  const highlightTimerRef = useRef(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((type, message) => {
    setToast({ type, message });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const applyIncomingPayload = useCallback((payload) => {
    if (!payload) return;

    setDbState({
      connections: payload.connections || EMPTY_STATE.connections,
      sql: payload.sql || EMPTY_STATE.sql,
      nosql: payload.nosql || EMPTY_STATE.nosql,
      stitchedProperties: payload.stitchedProperties || [],
      enrichedBookings: payload.enrichedBookings || [],
      syncedAt: payload.syncedAt || new Date().toISOString(),
    });

    if (Array.isArray(payload.traceHistory)) {
      setTraceHistory(payload.traceHistory);
    }

    if (payload.latestTrace) {
      setLatestTrace(payload.latestTrace);
    }

    const incomingTraceId = payload.latestTrace?.id || null;
    const incomingHighlights = payload.highlights || { sql: {}, nosql: {} };
    const hasHighlights =
      Object.keys(incomingHighlights.sql || {}).length > 0 ||
      Object.keys(incomingHighlights.nosql || {}).length > 0;

    if (hasHighlights && (!incomingTraceId || incomingTraceId !== lastTraceIdRef.current)) {
      lastTraceIdRef.current = incomingTraceId;
      setHighlights(incomingHighlights);
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = setTimeout(() => {
        setHighlights({ sql: {}, nosql: {} });
      }, 4500);
    }
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    let active = true;

    fetchState(true)
      .then((data) => {
        if (active) applyIncomingPayload(data);
      })
      .catch((err) => {
        if (active) showToast('error', `Gagal memuat state awal: ${err.message}`);
      });

    const socket = io('/', {
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));
    socket.on('db:update', (payload) => {
      if (active) applyIncomingPayload(payload);
    });

    return () => {
      active = false;
      socket.disconnect();
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (cleanupDragRef.current) cleanupDragRef.current();
    };
  }, [applyIncomingPayload, showToast]);

  const startInspectorDrag = (e, { fromCollapsed = false } = {}) => {
    if (!isDesktop || !mainRef.current) return;
    e.preventDefault();

    if (cleanupDragRef.current) cleanupDragRef.current();

    const startX = e.clientX;
    let moved = false;
    let latestWidth = fromCollapsed ? 0 : inspectorWidthPx;

    setIsDragging(true);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';

    const onPointerMove = (ev) => {
      if (!mainRef.current) return;
      const rect = mainRef.current.getBoundingClientRect();
      const maxWidth = Math.round(rect.width * 0.68);
      if (Math.abs(ev.clientX - startX) > 4) {
        moved = true;
      }

      const rawWidth = Math.max(0, Math.min(maxWidth, Math.round(rect.right - ev.clientX)));
      latestWidth = rawWidth;

      if (fromCollapsed && rawWidth > 24) {
        setInspectorOpen(true);
      }

      if (rawWidth < COLLAPSE_THRESHOLD_PX) {
        setWillCollapse(true);
        setInspectorWidthPx(rawWidth);
      } else {
        setWillCollapse(false);
        setInspectorWidthPx(rawWidth);
        lastOpenWidthRef.current = rawWidth;
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      cleanupDragRef.current = null;
    };

    const onPointerUp = () => {
      cleanup();
      setIsDragging(false);
      setWillCollapse(false);

      if (fromCollapsed && !moved) {
        // Simple click on edge pull-tab reopens panel cleanly
        setInspectorWidthPx(lastOpenWidthRef.current);
        setInspectorOpen(true);
        return;
      }

      if (latestWidth < COLLAPSE_THRESHOLD_PX) {
        setInspectorOpen(false);
        setInspectorWidthPx(lastOpenWidthRef.current);
      } else {
        const clamped = Math.max(260, latestWidth);
        lastOpenWidthRef.current = clamped;
        setInspectorWidthPx(clamped);
        setInspectorOpen(true);
      }
    };

    cleanupDragRef.current = cleanup;
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  };

  const handleResetDividerWidth = () => {
    if (!mainRef.current) return;
    const rect = mainRef.current.getBoundingClientRect();
    const def = Math.max(360, Math.min(540, Math.round(rect.width * 0.42)));
    lastOpenWidthRef.current = def;
    setInspectorWidthPx(def);
    setInspectorOpen(true);
  };

  const handleToggleInspector = () => {
    setInspectorOpen((prev) => {
      const next = !prev;
      if (next) {
        setInspectorWidthPx(lastOpenWidthRef.current || getDefaultInspectorWidth());
      }
      return next;
    });
  };

  const handleRefresh = async () => {
    setIsBusy(true);
    try {
      const data = await fetchState(true);
      applyIncomingPayload(data);
      showToast('success', 'Snapshot MySQL + MongoDB berhasil disinkronkan.');
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setIsBusy(false);
    }
  };

  const handleReset = async () => {
    setIsBusy(true);
    try {
      const data = await resetDemoData();
      applyIncomingPayload(data);
      showToast('success', 'Database MySQL & MongoDB dikembalikan ke data awal.');
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setIsBusy(false);
    }
  };

  const handleCreateBooking = async (formPayload) => {
    setIsBusy(true);
    try {
      const data = await createBooking(formPayload);
      applyIncomingPayload(data);
      setBookingModalProp(null);
      setActiveTab('bookings');
      showToast('success', 'Booking dibuat! MySQL Transaction & MongoDB Log selesai.');
    } catch (err) {
      if (err.data?.state) applyIncomingPayload(err.data.state);
      showToast('error', err.message);
    } finally {
      setIsBusy(false);
    }
  };

  const handleBookingAction = async (bookingId, action) => {
    setIsBusy(true);
    try {
      const data = await updateBookingStatus(bookingId, action);
      applyIncomingPayload(data);
      showToast(
        'success',
        action === 'settle'
          ? `Pembayaran booking #${bookingId} lunas (settlement).`
          : `Booking #${bookingId} dibatalkan & stok kamar dikembalikan.`
      );
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveNoSql = async (propertyId, payload) => {
    setIsBusy(true);
    try {
      const data = await updatePropertyNoSql(propertyId, payload);
      applyIncomingPayload(data);
      showToast('success', `Atribut NoSQL properti #${propertyId} diperbarui (0 SQL query).`);
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setIsBusy(false);
    }
  };

  const handleEditNoSqlForProperty = (propertyId) => {
    setSelectedNoSqlPropId(propertyId);
    setActiveTab('nosql');
  };

  const handleSaveProperty = async ({ mode, propertyId, payload }) => {
    setIsBusy(true);
    try {
      const data =
        mode === 'edit'
          ? await updatePropertySql(propertyId, payload)
          : await createProperty(payload);
      applyIncomingPayload(data);
      setPropertyModal(null);
      showToast(
        'success',
        mode === 'edit'
          ? `Data SQL properti #${propertyId} berhasil diperbarui.`
          : 'Properti baru berhasil dibuat di MySQL & MongoDB.'
      );
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setIsBusy(false);
    }
  };

  const handleDeleteProperty = async (property) => {
    const ok = window.confirm(
      `Hapus properti #${property.id} "${property.title}" dari MySQL (beserta booking & payment terkait) dan MongoDB?`
    );
    if (!ok) return;

    setIsBusy(true);
    try {
      const data = await deleteProperty(property.id);
      applyIncomingPayload(data);
      if (selectedNoSqlPropId === property.id) {
        const nextProp = (data.stitchedProperties || [])[0];
        if (nextProp) setSelectedNoSqlPropId(nextProp.id);
      }
      showToast('success', `Properti #${property.id} dihapus lintas MySQL & MongoDB.`);
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setIsBusy(false);
    }
  };

  const handleDeleteBooking = async (booking) => {
    const ok = window.confirm(
      `Hapus permanen Booking #${booking.id} (${booking.property_title}) dari MySQL?`
    );
    if (!ok) return;

    setIsBusy(true);
    try {
      const data = await deleteBooking(booking.id);
      applyIncomingPayload(data);
      showToast('success', `Booking #${booking.id} dan tagihan terkait berhasil dihapus.`);
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setIsBusy(false);
    }
  };

  const tenants = (dbState.sql?.users || []).filter((u) => u.role === 'tenant');
  const owners = (dbState.sql?.users || []).filter((u) => u.role === 'owner');
  const pendingCount = (dbState.enrichedBookings || []).filter(
    (b) => b.status === 'pending_payment'
  ).length;

  return (
    <div className="flex min-h-screen flex-col lg:h-screen lg:overflow-hidden">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        pendingBookingsCount={pendingCount}
        connections={dbState.connections}
        socketConnected={socketConnected}
        inspectorOpen={inspectorOpen}
        onToggleInspector={handleToggleInspector}
        isBusy={isBusy}
        onRefresh={handleRefresh}
        onReset={handleReset}
      />

      {toast && (
        <div className="fixed bottom-4 left-4 z-50 flex max-w-md items-center gap-2 rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2.5 text-xs font-semibold text-slate-800 shadow-lg backdrop-blur-sm sm:bottom-5 sm:left-5">
          {toast.type === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Main Split Workspace with Resizable / Drag-to-Collapse Status DB Panel */}
      <main
        ref={mainRef}
        className="relative flex flex-1 flex-col lg:min-h-0 lg:flex-row lg:overflow-hidden"
      >
        {/* Primary Content Panel */}
        <div className="min-w-0 flex-1 lg:min-h-0">
          <LeftPanel
            activeTab={activeTab}
            inspectorOpen={inspectorOpen}
            stitchedProperties={dbState.stitchedProperties}
            enrichedBookings={dbState.enrichedBookings}
            selectedNoSqlPropId={selectedNoSqlPropId}
            onSelectNoSqlProp={setSelectedNoSqlPropId}
            isBusy={isBusy}
            onOpenBookingModal={setBookingModalProp}
            onOpenCreateProperty={() => setPropertyModal({ mode: 'create', property: null })}
            onEditPropertySql={(prop) => setPropertyModal({ mode: 'edit', property: prop })}
            onDeleteProperty={handleDeleteProperty}
            onEditNoSqlForProperty={handleEditNoSqlForProperty}
            onBookingAction={handleBookingAction}
            onDeleteBooking={handleDeleteBooking}
            onSaveNoSql={handleSaveNoSql}
            onQueryExecuted={applyIncomingPayload}
          />
        </div>

        {/* Desktop Drag Divider (only when open) */}
        {isDesktop && inspectorOpen && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Geser untuk mengubah lebar atau menutup panel Status Database"
            onPointerDown={(e) => startInspectorDrag(e, { fromCollapsed: false })}
            onDoubleClick={handleResetDividerWidth}
            title="Geser ke kanan hingga habis untuk menutup • Klik 2x untuk reset ukuran"
            className={`group relative z-20 flex w-2.5 shrink-0 cursor-col-resize items-center justify-center border-l border-slate-200 bg-slate-100/80 transition-colors hover:bg-indigo-100 ${
              isDragging ? 'bg-indigo-200' : ''
            }`}
          >
            <div className="flex h-10 w-3.5 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-400 shadow-sm transition group-hover:border-indigo-400 group-hover:text-indigo-600">
              <GripVertical className="h-3 w-3" />
            </div>

            {willCollapse && (
              <div className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white shadow-lg">
                Lepaskan untuk menyembunyikan
              </div>
            )}
          </div>
        )}

        {/* Right Status Database Panel */}
        {inspectorOpen && (
          <div
            style={isDesktop ? { width: `${inspectorWidthPx}px` } : undefined}
            className={`shrink-0 overflow-hidden border-t border-slate-200 lg:min-h-0 lg:border-t-0 ${
              isDragging ? '' : 'lg:transition-[width,opacity] lg:duration-150'
            } ${willCollapse ? 'opacity-40' : 'opacity-100'}`}
          >
            <RightPanel
              state={dbState}
              latestTrace={latestTrace}
              traceHistory={traceHistory}
              highlights={highlights}
              onClose={() => setInspectorOpen(false)}
            />
          </div>
        )}

        {/* Desktop Edge Pull-Tab when Panel is Collapsed (0px) */}
        {isDesktop && !inspectorOpen && (
          <button
            type="button"
            onPointerDown={(e) => startInspectorDrag(e, { fromCollapsed: true })}
            title="Klik atau geser ke kiri untuk membuka Status Database"
            className="fixed right-0 top-1/2 z-20 flex -translate-y-1/2 cursor-col-resize flex-col items-center gap-1.5 rounded-l-xl border border-r-0 border-slate-300 bg-slate-900 px-1.5 py-3 text-[10px] font-bold tracking-wider text-slate-200 shadow-lg transition hover:bg-slate-800 hover:pr-2"
          >
            <ChevronLeft className="h-3.5 w-3.5 text-indigo-400" />
            <span className="[writing-mode:vertical-rl]">STATUS DB</span>
          </button>
        )}
      </main>

      <BookingModal
        property={bookingModalProp}
        tenants={tenants}
        isBusy={isBusy}
        onClose={() => setBookingModalProp(null)}
        onSubmit={handleCreateBooking}
      />

      <PropertyModal
        modalState={propertyModal}
        owners={owners}
        isBusy={isBusy}
        onClose={() => setPropertyModal(null)}
        onSubmit={handleSaveProperty}
      />
    </div>
  );
}
