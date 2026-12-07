async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.data = data;
    throw err;
  }
  return data;
}

export function fetchState(withTrace = false) {
  return request(`/api/state${withTrace ? '?withTrace=1' : ''}`);
}

export function fetchStitchedProperties(params = {}) {
  const qs = new URLSearchParams();
  if (params.city) qs.set('city', params.city);
  if (params.maxPrice) qs.set('maxPrice', String(params.maxPrice));
  if (params.facility) qs.set('facility', params.facility);
  if (params.petAllowed !== null && params.petAllowed !== undefined && params.petAllowed !== '') {
    qs.set('petAllowed', String(params.petAllowed));
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return request(`/api/properties/stitched${suffix}`);
}

export function createProperty(payload) {
  return request('/api/properties', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updatePropertySql(propertyId, payload) {
  return request(`/api/properties/${propertyId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deleteProperty(propertyId) {
  return request(`/api/properties/${propertyId}`, {
    method: 'DELETE',
  });
}

export function createBooking(payload) {
  return request('/api/bookings', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateBookingStatus(bookingId, action) {
  return request(`/api/bookings/${bookingId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ action }),
  });
}

export function deleteBooking(bookingId) {
  return request(`/api/bookings/${bookingId}`, {
    method: 'DELETE',
  });
}

export function updatePropertyNoSql(propertyId, payload) {
  return request(`/api/properties/${propertyId}/nosql`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function resetDemoData() {
  return request('/api/reset', {
    method: 'POST',
  });
}

export function executeSqlQuery(sql) {
  return request('/api/query/sql', {
    method: 'POST',
    body: JSON.stringify({ sql }),
  });
}

export function executeNoSqlQuery(payload) {
  return request('/api/query/nosql', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
