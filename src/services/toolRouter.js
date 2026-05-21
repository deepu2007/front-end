// src/services/toolRouter.js
// UPDATED: API paths aligned exactly with api.js endpoint definitions.
// Uses previu_token (same key as api.js axios interceptor).

const BASE_URL = process.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

function authHeaders(jwt) {
  return {
    'Content-Type': 'application/json',
    ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
  };
}

async function apiGet(path, jwt) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: 'GET',
    headers: authHeaders(jwt),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.message ?? `GET ${path} → ${res.status}`);
  }
  return res.json();
}

async function apiPost(path, body, jwt) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: authHeaders(jwt),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.message ?? `POST ${path} → ${res.status}`);
  }
  return res.json();
}

async function apiPut(path, body, jwt) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: 'PUT',
    headers: authHeaders(jwt),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.message ?? `PUT ${path} → ${res.status}`);
  }
  return res.json();
}

// ─── book_appointment ────────────────────────────────────────────────────────
// Matches api.js appointmentAPI shape exactly:
//   GET  /appointments/patient/{patientId}
//   GET  /appointments/patient/{patientId}/upcoming
//   GET  /appointments/available-slots?doctorId=&date=
//   GET  /doctors
//   POST /appointments

async function handleBookAppointment(input, jwt) {
  const { action, patientId, doctorId, appointmentDate, appointmentTime, appointmentType, confirmed } = input;

  switch (action) {
    case 'list_doctors':
      // Returns all doctors; isAvailable flag on each lets Claude filter
      return apiGet('/doctors', jwt);

    case 'get_appointments':
      // Upcoming appointments for this patient
      return apiGet(`/appointments/patient/${patientId}/upcoming`, jwt);

    case 'get_available_slots': {
      // GET /appointments/available-slots?doctorId=&date=
      if (!doctorId || !appointmentDate) {
        return { error: 'doctorId and appointmentDate (YYYY-MM-DD) are required.' };
      }
      // Guard: doctorId must be a valid UUID — Claude must call list_doctors first
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (!uuidRegex.test(doctorId)) {
        return {
          error: `Invalid doctorId "${doctorId}". Call list_doctors first and use the UUID "id" field from the response. Never guess or invent a doctor ID.`,
        };
      }
      return apiGet(`/appointments/available-slots?doctorId=${doctorId}&date=${appointmentDate}`, jwt);
    }

    case 'create_appointment': {
      if (!confirmed) {
        return {
          status: 'awaiting_confirmation',
          message: 'Please confirm with the patient before booking.',
        };
      }
      if (!doctorId || !appointmentDate || !appointmentTime) {
        return { error: 'doctorId, appointmentDate, and appointmentTime are required.' };
      }
      // Guard: doctorId must be a valid UUID
      const uuidRegex2 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (!uuidRegex2.test(doctorId)) {
        return {
          error: `Invalid doctorId "${doctorId}". Call list_doctors first and use the UUID "id" field from the response.`,
        };
      }
      // POST /appointments — matches appointmentAPI.create(data)
      return apiPost('/appointments', {
        patientId,
        doctorId,
        appointmentDate,
        appointmentTime,
        appointmentType: appointmentType ?? 'CONSULTATION',
      }, jwt);
    }

    default:
      return { error: `Unknown action: ${action}` };
  }
}

// ─── order_lab_test ──────────────────────────────────────────────────────────
// Matches api.js labTestAPI shape exactly:
//   GET  /labtest/catalog/list?minPrice=&maxPrice=&gender=&page=&pageSize=
//   POST /labtest/slots/search
//   POST /labtest/orders

async function handleOrderLabTest(input, jwt) {
  const { action, patientId, minPrice, maxPrice, gender, page, pageSize, slotSearchRequest, orderRequest, confirmed } = input;

  switch (action) {
    case 'list_catalog': {
      const params = new URLSearchParams({
        minPrice:  minPrice  ?? 0,
        maxPrice:  maxPrice  ?? 10000,
        gender:    gender    ?? 'MALE',
        page:      page      ?? 1,
        pageSize:  pageSize  ?? 5,
      });
      return apiGet(`/labtest/catalog/list?${params}`, jwt);
    }

    case 'search_slots': {
      if (!slotSearchRequest) return { error: 'slotSearchRequest body is required.' };

      // Guard: Thyrocare requires patients[] array — build one if Claude omitted it
      const safeSlotRequest = buildSafeSlotRequest(slotSearchRequest, input);

      // POST /labtest/slots/search
      return apiPost('/labtest/slots/search', safeSlotRequest, jwt);
    }

    case 'create_order': {
      if (!confirmed) {
        return {
          status: 'awaiting_confirmation',
          message: 'Please confirm with the patient before placing the order.',
        };
      }
      if (!orderRequest) return { error: 'orderRequest body is required.' };

      // Sanitise orderRequest — CreateOrderRequest$OrderPrice expects String not Number.
      // Claude sometimes sends price as integer (e.g. 1600) instead of string ("1600").
      const sanitisedOrder = sanitiseOrderRequest(orderRequest);

      // POST /labtest/orders
      return apiPost('/labtest/orders', sanitisedOrder, jwt);
    }

    default:
      return { error: `Unknown action: ${action}` };
  }
}

// ─── update_profile ──────────────────────────────────────────────────────────
// Matches api.js patientAPI + addressAPI shape exactly:
//   GET /patients/{id}
//   PUT /patients/{id}
//   PUT /patients/{patientId}/addresses/{addressId}

async function handleUpdateProfile(input, jwt) {
  const { action, patientId, updates, addressUpdates, addressId, confirmed } = input;

  switch (action) {
    case 'get_profile':
      // GET /patients/{id} — matches patientAPI.get(id)
      return apiGet(`/patients/${patientId}`, jwt);

    case 'update_profile': {
      if (!confirmed) {
        return {
          status: 'awaiting_confirmation',
          message: 'Please confirm the changes with the patient before saving.',
        };
      }
      if (!updates || Object.keys(updates).length === 0) {
        return { error: 'No fields provided to update.' };
      }
      // PUT /patients/{id} — matches patientAPI.update(id, data)
      return apiPut(`/patients/${patientId}`, updates, jwt);
    }

    case 'update_address': {
      if (!confirmed) {
        return {
          status: 'awaiting_confirmation',
          message: 'Please confirm the address changes with the patient before saving.',
        };
      }
      if (!addressId) return { error: 'addressId is required for update_address.' };
      if (!addressUpdates || Object.keys(addressUpdates).length === 0) {
        return { error: 'No address fields provided to update.' };
      }
      // PUT /patients/{patientId}/addresses/{addressId} — matches addressAPI.update()
      return apiPut(`/patients/${patientId}/addresses/${addressId}`, addressUpdates, jwt);
    }

    default:
      return { error: `Unknown action: ${action}` };
  }
}

// ─── Slot request builder ─────────────────────────────────────────────────────
// Thyrocare requires patients[] array in slot search.
// Claude sometimes omits it or sends wrong fields — this builds a valid shape.

function buildSafeSlotRequest(slotSearchRequest, toolInput) {
  const req = { ...slotSearchRequest };

  // Remove fields Thyrocare doesn't recognise
  delete req.preferredTime;

  // Valid Thyrocare item types
  const VALID_TYPES = ['OFFER', 'PSKU', 'SSKU', 'OSKU'];

  const normaliseType = (t) => {
    if (!t) return 'SSKU';
    const upper = t.toUpperCase();
    // Map common aliases
    if (upper === 'PACKAGE' || upper === 'SKU') return 'SSKU';
    return VALID_TYPES.includes(upper) ? upper : 'SSKU';
  };

  if (!req.patients || !Array.isArray(req.patients) || req.patients.length === 0) {
    const testCode = req.testCode || req.itemId || '';
    const testName = req.testName || testCode || 'Lab Test';
    const testType = normaliseType(req.testType);  // normalise, default SSKU

    delete req.testCode;
    delete req.testName;
    delete req.testType;
    delete req.itemId;

    req.patients = [{
      name:    toolInput.patientName || 'Patient',
      gender:  (toolInput.gender || 'MALE').toUpperCase(),
      age:     toolInput.age || 30,
      ageType: 'YEAR',
      items:   testCode ? [{ id: testCode, type: testType, name: testName }] : [],
    }];
  } else {
    // Normalise existing patients
    req.patients = req.patients.map(p => ({
      ...p,
      gender: p.gender ? p.gender.toUpperCase() : 'MALE',
      ageType: p.ageType ? p.ageType.toUpperCase() : 'YEAR',
      items: Array.isArray(p.items) ? p.items.map(item => ({
        ...item,
        type: normaliseType(item.type),  // fix Package → SSKU etc.
      })) : p.items,
    }));
  }

  return req;
}

// ─── Order request sanitiser ─────────────────────────────────────────────────
// CreateOrderRequest$OrderPrice expects all price/amount fields as Strings.
// Claude occasionally sends them as Numbers — this coerces them safely.

function sanitiseOrderRequest(order) {
  if (!order || typeof order !== 'object') return order;

  const coerce = (obj) => {
    if (!obj || typeof obj !== 'object') return obj;
    const result = Array.isArray(obj) ? [] : {};
    for (const [key, val] of Object.entries(obj)) {
      // Price/amount/rate fields must be strings
      const priceKeys = ['amount', 'price', 'sellingPrice', 'listingPrice',
                         'rate', 'totalAmount', 'discount', 'tax'];
      if (priceKeys.includes(key) && typeof val === 'number') {
        result[key] = String(val);
      } else if (val && typeof val === 'object') {
        result[key] = coerce(val);
      } else {
        result[key] = val;
      }
    }
    return result;
  };

  return coerce(order);
}

// ─── Public dispatcher ────────────────────────────────────────────────────────

export async function executeToolCall(toolName, input, jwt) {
  switch (toolName) {
    case 'book_appointment': return handleBookAppointment(input, jwt);
    case 'order_lab_test':   return handleOrderLabTest(input, jwt);
    case 'update_profile':   return handleUpdateProfile(input, jwt);
    default: return { error: `Unknown tool: ${toolName}` };
  }
}
