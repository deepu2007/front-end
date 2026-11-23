import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';

import LabTestPaymentCard from './LabTestPaymentCard';
import { payAndCreateLabTestOrder, payAndCreateLabTestOrderWithWallet } from '../../../utils/labTestPayment';
import { walletAPI } from '../../../services/api';

vi.mock('../../../utils/labTestPayment', () => ({
  payAndCreateLabTestOrder: vi.fn(),
  payAndCreateLabTestOrderWithWallet: vi.fn(),
}));
vi.mock('../../../services/api', () => ({
  walletAPI: { getBalance: vi.fn() },
}));
vi.mock('../../Icon', () => ({ default: () => null }));

global.IS_REACT_ACT_ENVIRONMENT = true;

const patient = { id: 'p1', firstName: 'Deepu', lastName: 'Nair', email: 'deepu.nair@example.com', phone: '9845012345' };
const orderPayload = {
  address: { addressLine1: '12 MG Road', city: 'BENGALURU', state: 'KARNATAKA', country: 'India', pincode: '560078' },
  appointment: { date: '2026-10-20', startTime: '08:20', timeZone: 'IST' },
  patients: [{ name: 'Deepu Nair', items: [{ id: 'AAROGYAM 1.3', name: 'AAROGYAM 1.3' }] }],
};
const summary = {
  patientName: 'Deepu Nair', phone: '9845012345', email: 'deepu.nair@example.com',
  addressLine: '12 MG Road, BENGALURU, KARNATAKA, 560078', pincode: '560078',
  date: '2026-10-20', startTime: '08:20', items: ['AAROGYAM 1.3'],
};
const home = { id: 'a1', addressType: 'HOME', street: '12 MG Road', city: 'Bengaluru', state: 'Karnataka', zipCode: '560078' };
const other = { id: 'a3', addressType: 'OTHER', street: '9 1st Cross', city: 'Bengaluru', state: 'Karnataka', zipCode: '560078' };

let container;
let root;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  // CRA's Jest config resets mocks before every test, so behaviour is (re)set here, not in the factory.
  walletAPI.getBalance.mockResolvedValue({ data: { balanceMinorUnits: 0 } });
  payAndCreateLabTestOrder.mockImplementation(() => new Promise(() => {}));            // never resolves: we only inspect the call
  payAndCreateLabTestOrderWithWallet.mockImplementation(() => new Promise(() => {}));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const render = (props) => act(() => {
  root.render(<LabTestPaymentCard patient={patient} panelName="AAROGYAM 1.3" testCode="AAROGYAM 1.3"
    orderPayload={orderPayload} {...props} />);
});

const clickPay = () => {
  const pay = [...container.querySelectorAll('[role="button"]')].find((n) => n.textContent.includes('Pay & Book'));
  act(() => Simulate.click(pay));
};

test('shows the full review the assistant never saw', () => {
  render({ summary, savedAddresses: [home], selectedAddressId: 'a1' });
  const text = container.querySelector('[data-testid="order-review"]').textContent;
  expect(text).toContain('Deepu Nair');
  expect(text).toContain('9845012345');
  expect(text).toContain('deepu.nair@example.com');
  expect(text).toContain('12 MG Road, BENGALURU, KARNATAKA, 560078');
  expect(text).toContain('2026-10-20 at 08:20');
  expect(text).toContain('AAROGYAM 1.3');
});

test('with one saved address there is nothing to switch, only the hint to ask the assistant', () => {
  render({ summary, savedAddresses: [home], selectedAddressId: 'a1' });
  expect(container.querySelector('select')).toBeNull();
  expect(container.textContent).toContain('Need a different pincode? Tell the assistant');
});

test('switching to another saved address updates what is shown AND what is sent to payment, same pincode', () => {
  render({ summary, savedAddresses: [home, other], selectedAddressId: 'a1' });
  const select = container.querySelector('select');
  expect(select).not.toBeNull();

  act(() => Simulate.change(select, { target: { value: 'a3' } }));
  expect(container.querySelector('[data-testid="order-review"]').textContent).toContain('9 1st Cross');

  clickPay();
  expect(payAndCreateLabTestOrder).toHaveBeenCalledTimes(1);
  const sent = payAndCreateLabTestOrder.mock.calls[0][0].orderPayload;
  expect(sent.address).toMatchObject({ addressLine1: '9 1st Cross', pincode: '560078', city: 'BENGALURU' });
  expect(sent.appointment).toEqual(orderPayload.appointment);   // the booked slot is untouched
  expect(sent.patients).toEqual(orderPayload.patients);
});

test('paying without switching sends the original payload and the patient details for checkout', () => {
  render({ summary, savedAddresses: [home, other], selectedAddressId: 'a1' });
  clickPay();
  const args = payAndCreateLabTestOrder.mock.calls[0][0];
  expect(args.orderPayload).toEqual(orderPayload);
  expect(args).toMatchObject({ patientName: 'Deepu Nair', patientEmail: 'deepu.nair@example.com', patientPhone: '9845012345' });
});

test('an older card message without a summary still renders as before', () => {
  render({});
  expect(container.querySelector('[data-testid="order-review"]')).toBeNull();
  expect(container.textContent).toContain('AAROGYAM 1.3');
  expect(container.textContent).toContain('Pay & Book Test');
});
