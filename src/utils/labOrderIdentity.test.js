import {
  applyPatientToSlotSearch, applyPatientToOrder, pickAddress, compactAddressOptions,
  sameResolvedPincode, applySavedAddressToOrderPayload, buildOrderSummary, formatAddress, fullName, missingOrderFields,
} from './labOrderIdentity';

const profile = {
  id: 'p1', firstName: 'Deepu', lastName: 'Nair', email: 'deepu.nair@example.com',
  phone: '9845012345', age: 47, gender: 'MALE',
};
const home = { id: 'a1', addressType: 'HOME', street: '12 MG Road', city: 'Bengaluru', state: 'Karnataka', zipCode: '560078', isDefault: true, landmark: 'Near park' };
const office = { id: 'a2', addressType: 'WORK', street: '5 Brigade Rd', city: 'Bengaluru', state: 'Karnataka', zipCode: '560001', isDefault: false };
const home2 = { id: 'a3', addressType: 'OTHER', street: '9 1st Cross', city: 'Bengaluru', state: 'Karnataka', zipCode: '560078', isDefault: false };

const items = [{ id: 'AAROGYAM 1.3', type: 'SSKU', name: 'AAROGYAM 1.3' }];

describe('applyPatientToOrder', () => {
  const fromModel = {
    email: 'wrong@x.com', contactNumber: '1111111111',
    appointment: { date: '2026-10-20', startTime: '08:20', timeZone: 'IST' },
    patients: [{ name: 'D Nair', age: 99, gender: 'FEMALE', email: 'wrong@x.com', contactNumber: '1111111111', items }],
  };

  test('overwrites whatever identity the model supplied with the real profile', () => {
    const o = applyPatientToOrder(fromModel, profile, null);
    expect(o.email).toBe('deepu.nair@example.com');
    expect(o.contactNumber).toBe('9845012345');
    expect(o.patients[0]).toMatchObject({ name: 'Deepu Nair', age: 47, gender: 'MALE',
      email: 'deepu.nair@example.com', contactNumber: '9845012345' });
  });

  test('keeps the model\'s test choice and slot', () => {
    const o = applyPatientToOrder(fromModel, profile, null);
    expect(o.patients[0].items).toEqual(items);
    expect(o.appointment).toEqual(fromModel.appointment);
  });

  test('works when the model sent no identity at all (the new normal)', () => {
    const o = applyPatientToOrder({ appointment: fromModel.appointment, patients: [{ items }] }, profile, null);
    expect(o.patients[0]).toMatchObject({ name: 'Deepu Nair', age: 47, gender: 'MALE' });
    expect(o.email).toBe('deepu.nair@example.com');
  });

  test('a chosen saved address replaces the order address, in the shape the builder maps', () => {
    const o = applyPatientToOrder(fromModel, profile, home);
    expect(o.address).toMatchObject({ street: '12 MG Road', zipCode: '560078', city: 'Bengaluru', landmark: 'Near park' });
  });

  test('an address the patient typed in chat is left alone when no saved address is chosen', () => {
    const typed = { street: '7 New Rd', zipCode: '560099', city: 'Bengaluru', state: 'Karnataka' };
    expect(applyPatientToOrder({ ...fromModel, address: typed }, profile, null).address).toEqual(typed);
  });

  test('only the first patient is overwritten; other entries are untouched', () => {
    const o = applyPatientToOrder({ patients: [{ items }, { name: 'Other', age: 5, items }] }, profile, null);
    expect(o.patients[1]).toEqual({ name: 'Other', age: 5, items });
  });

  test('does not mutate its input; tolerates a missing profile', () => {
    const copy = JSON.parse(JSON.stringify(fromModel));
    applyPatientToOrder(fromModel, profile, home);
    expect(fromModel).toEqual(copy);
    expect(applyPatientToOrder(fromModel, null, null).email).toBe('wrong@x.com');
  });
});

describe('applyPatientToSlotSearch', () => {
  test('overwrites name/age/gender, keeps items and pincode', () => {
    const r = applyPatientToSlotSearch({ appointmentDate: '2026-10-20', pincode: '560078',
      patients: [{ name: 'x', gender: 'FEMALE', age: 1, ageType: 'YEAR', items }] }, profile);
    expect(r.patients[0]).toMatchObject({ name: 'Deepu Nair', gender: 'MALE', age: 47, ageType: 'YEAR', items });
    expect(r.pincode).toBe('560078');
  });
  test('passes through when there is no patients array or no profile', () => {
    const req = { pincode: '560078' };
    expect(applyPatientToSlotSearch(req, profile)).toEqual(req);
    expect(applyPatientToSlotSearch(req, null)).toBe(req);
  });
});

describe('pickAddress', () => {
  const all = [home, office, home2];
  test('an explicit id wins; an unknown id is null (never a silent fallback)', () => {
    expect(pickAddress(all, { addressId: 'a2' })).toBe(office);
    expect(pickAddress(all, { addressId: 'nope' })).toBeNull();
  });
  test('without an id: the default saved address at the searched pincode, else any at that pincode', () => {
    expect(pickAddress(all, { searchedPincode: '560078' })).toBe(home);
    expect(pickAddress([office, home2], { searchedPincode: '560078' })).toBe(home2);
    expect(pickAddress(all, { searchedPincode: '999999' })).toBeNull();
  });
  test('does not override an address the model supplied itself', () => {
    expect(pickAddress(all, { searchedPincode: '560078', hasOwnAddress: true })).toBeNull();
  });
});

describe('what the model is shown and what the card offers', () => {
  test('address options for the model never contain street, landmark, phone or email', () => {
    const json = JSON.stringify(compactAddressOptions([home, office]));
    expect(json).not.toMatch(/MG Road|Brigade|Near park|street|landmark/);
    expect(JSON.parse(json)[0]).toEqual({ id: 'a1', addressType: 'HOME', city: 'Bengaluru', zipCode: '560078', isDefault: true });
  });
  test('the card may only offer addresses at the booked pincode', () => {
    expect(sameResolvedPincode([home, office, home2], '560078').map((a) => a.id)).toEqual(['a1', 'a3']);
  });
});

describe('card re-selection and summary', () => {
  const payload = {
    email: 'deepu.nair@example.com', contactNumber: '+91-9845012345',
    address: { addressLine1: '12 MG Road', city: 'BENGALURU', state: 'KARNATAKA', country: 'India', pincode: '560078' },
    appointment: { date: '2026-10-20', startTime: '08:20', timeZone: 'IST' },
    patients: [{ name: 'Deepu Nair', items }],
  };

  test('re-pointing at another saved address keeps the pincode and everything else', () => {
    const p = applySavedAddressToOrderPayload(payload, home2);
    expect(p.address).toEqual({ addressLine1: '9 1st Cross', city: 'BENGALURU', state: 'KARNATAKA', country: 'India', pincode: '560078' });
    expect(p.appointment).toEqual(payload.appointment);
    expect(p.patients).toEqual(payload.patients);
    expect(payload.address.addressLine1).toBe('12 MG Road');   // input untouched
  });

  test('the summary shows the full details the model never saw', () => {
    const s = buildOrderSummary(payload, profile);
    expect(s).toMatchObject({ patientName: 'Deepu Nair', phone: '9845012345', email: 'deepu.nair@example.com',
      pincode: '560078', date: '2026-10-20', startTime: '08:20', items: ['AAROGYAM 1.3'] });
    expect(s.addressLine).toBe('12 MG Road, BENGALURU, KARNATAKA, 560078');
  });

  test('formatAddress handles both the saved and the order shape; fullName tolerates gaps', () => {
    expect(formatAddress(home)).toBe('12 MG Road, Near park, Bengaluru, Karnataka, 560078');
    expect(formatAddress(payload.address)).toBe('12 MG Road, BENGALURU, KARNATAKA, 560078');
    expect(fullName({ firstName: 'Deepu', lastName: null })).toBe('Deepu');
  });
});

describe('missingOrderFields', () => {
  test('a complete profile is fine', () => {
    expect(missingOrderFields(profile)).toEqual([]);
  });
  test('names every field the order cannot go out without', () => {
    expect(missingOrderFields({ firstName: 'A' })).toEqual(['email', 'phone number', 'age', 'gender']);
  });
  test('age 0 is a value; an unrecognised gender is missing; a short phone is missing', () => {
    expect(missingOrderFields({ ...profile, age: 0 })).toEqual([]);
    expect(missingOrderFields({ ...profile, gender: 'unknown' })).toEqual(['gender']);
    expect(missingOrderFields({ ...profile, phone: '12345' })).toEqual(['phone number']);
    expect(missingOrderFields({ ...profile, email: 'not-an-email' })).toEqual(['email']);
  });
  test('gender is case-insensitive', () => {
    expect(missingOrderFields({ ...profile, gender: 'female' })).toEqual([]);
  });
});
