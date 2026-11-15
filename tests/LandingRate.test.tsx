import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { useAuth } from '../src/auth/AuthContext';
import { getSellerFile } from '../src/api/purchase';
import { searchProducts } from '../src/api/catalog';
import { proxyCreateListing } from '../src/api/proxy';
import { EnterListingPage } from '../src/desks/purchase/EnterListingPage';
import { landingRatePaise, rupeesToPaise } from '../src/lib/landingRate';

/** Funnel Phase 7 — Landing rate on Enter a listing: FOR Indore, or an ex-works rate plus the cost of landing a box. */

vi.mock('../src/auth/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../src/components/dev/DevNote', () => ({ DevNote: () => null }));
vi.mock('../src/api/purchase', () => ({
  getSellerFile: vi.fn(),
  postSellerCatalogueEntry: vi.fn(),
}));
vi.mock('../src/api/catalog', () => ({ searchProducts: vi.fn() }));
vi.mock('../src/api/proxy', () => ({ proxyCreateListing: vi.fn() }));

const catalogue = (unitsPerBox: number) => ({
  entryId: null,
  source: 'dealership',
  technical: 'Metalaxyl',
  manufacturerName: 'Syngenta',
  productState: 'live',
  manufacturerState: 'live',
  productActive: true,
  packsDetailed: false,
  setAt: '2026-10-24T00:00:00.000Z',
  setBy: null,
  productId: 'p1',
  brand: 'zura',
  packs: [
    {
      skuId: 'k1',
      packLabel: '1 LTR',
      baseUnitsPerBox: unitsPerBox,
      skuState: 'live',
      listed: false,
      listingRatePaise: null,
    },
  ],
});

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue({
    login: vi.fn(),
    verifyMfa: vi.fn(),
    logout: vi.fn(),
    hasPermission: () => true,
    status: 'authenticated',
    me: null,
    callApi: ((fn: (token: string) => unknown) => fn('token')) as never,
    sessionExpiredNotice: false,
    dismissSessionExpiredNotice: vi.fn(),
  });
  vi.mocked(getSellerFile)
    .mockReset()
    .mockResolvedValue({
      sellerId: 's1',
      counterpartyId: 'c1',
      firm: 'Madhya Bharat Agro',
      catalogue: [catalogue(20)],
    } as never);
  vi.mocked(searchProducts).mockReset().mockResolvedValue([]);
  vi.mocked(proxyCreateListing)
    .mockReset()
    .mockResolvedValue({ listingId: 'l1' } as never);
});

async function openForm() {
  render(
    <MemoryRouter initialEntries={['/purchase/sellers/s1/listing/new']}>
      <Routes>
        <Route path="/purchase/sellers/:id/listing/new" element={<EnterListingPage />} />
      </Routes>
    </MemoryRouter>,
  );
  const box = await screen.findByRole('combobox', { name: /^product/i });
  fireEvent.focus(box);
  fireEvent.change(box, { target: { value: 'zura' } });
  fireEvent.mouseDown(await screen.findByRole('option', { name: /zura/ }));
  await screen.findByLabelText(/^Pack/);
}

const choose = (name: RegExp) => fireEvent.click(screen.getByRole('radio', { name }));
const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

function fillTheRest() {
  type(/^MOQ/, '1');
  type(/^Quantity/, '100');
  type(/^Authority/, 'He rang at 4');
}

describe('the same maths as the server', () => {
  it('landing = ex + round(cost of a box ÷ units in a box)', () => {
    expect(landingRatePaise(28000, 0, 20)).toBe(28000);
    expect(landingRatePaise(28000, 5000, 20)).toBe(28250);
    expect(landingRatePaise(10000, 1001, 3)).toBe(10334);
    expect(landingRatePaise(10000, 1000, 3)).toBe(10333);
    expect(landingRatePaise(10000, 1000, 10.5)).toBe(10095);
    expect(landingRatePaise(100, 5, 10)).toBe(101);
  });

  it('reads rupees as whole paise, and empty or junk as nothing', () => {
    expect(rupeesToPaise('270.05')).toBe(27005);
    expect(rupeesToPaise('0')).toBe(0);
    expect(rupeesToPaise('')).toBeNull();
    expect(rupeesToPaise('abc')).toBeNull();
  });
});

describe('Enter a listing — how he quoted the rate', () => {
  it('starts on FOR Indore, exactly as it was, with no ex-works fields', async () => {
    await openForm();
    expect(screen.getByRole('radio', { name: 'FOR Indore' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByLabelText(/Rate, FOR Indore/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Ex-works rate/)).toBeNull();
    expect(screen.queryByRole('status', { name: 'Landing rate' })).toBeNull();
  });

  it('Ex mode asks for the ex-works rate and the landing cost, and shows the landing rate worked out', async () => {
    await openForm();
    choose(/Ex-works/);
    expect(screen.queryByLabelText(/Rate, FOR Indore/)).toBeNull();
    const calc = screen.getByRole('status', { name: 'Landing rate' });
    expect(calc).toHaveTextContent('Enter both figures');

    type(/Ex-works rate/, '270');
    expect(calc).toHaveTextContent('Enter both figures'); // one figure is not enough
    type(/Landing cost per box/, '40');
    // 40.00 ÷ 20 units = 2.00 a unit.
    expect(calc).toHaveTextContent('₹272.00 per unit');
    expect(calc).toHaveTextContent('₹270.00 + ₹40.00 ÷ 20 units in a box');
    expect(calc).toHaveTextContent('Worked out for you');
  });

  it('the landing cost may be 0', async () => {
    await openForm();
    choose(/Ex-works/);
    type(/Ex-works rate/, '270');
    type(/Landing cost per box/, '0');
    expect(screen.getByRole('status', { name: 'Landing rate' })).toHaveTextContent(
      '₹270.00 per unit',
    );
  });

  it('the landing rate is never typed: there is no field for it', async () => {
    await openForm();
    choose(/Ex-works/);
    expect(screen.queryByRole('spinbutton', { name: /landing rate/i })).toBeNull();
    expect(screen.queryByRole('textbox', { name: /landing rate/i })).toBeNull();
  });

  it('sends the two raw figures and no rate, so the server works the landing rate out', async () => {
    await openForm();
    choose(/Ex-works/);
    type(/Ex-works rate/, '270.05');
    type(/Landing cost per box/, '40');
    fillTheRest();
    fireEvent.click(screen.getByRole('button', { name: /Put it on the board/ }));
    await waitFor(() => expect(proxyCreateListing).toHaveBeenCalledTimes(1));
    const line = vi.mocked(proxyCreateListing).mock.calls[0]![1].lines[0]!;
    expect(line).toMatchObject({ rateType: 'ex', exRatePaise: 27005, colPerBoxPaise: 4000 });
    expect(line).not.toHaveProperty('ratePaise');
  });

  it('FOR still sends the typed rate and nothing about ex-works', async () => {
    await openForm();
    type(/Rate, FOR Indore/, '280');
    fillTheRest();
    fireEvent.click(screen.getByRole('button', { name: /Put it on the board/ }));
    await waitFor(() => expect(proxyCreateListing).toHaveBeenCalledTimes(1));
    const line = vi.mocked(proxyCreateListing).mock.calls[0]![1].lines[0]!;
    expect(line).toMatchObject({ ratePaise: 28000 });
    expect(line).not.toHaveProperty('rateType');
    expect(line).not.toHaveProperty('exRatePaise');
  });

  it('will not send an Ex line without both figures, and says which is missing', async () => {
    await openForm();
    choose(/Ex-works/);
    fillTheRest();
    fireEvent.click(screen.getByRole('button', { name: /Put it on the board/ }));
    expect(await screen.findByText(/Enter the ex-works rate/)).toBeInTheDocument();
    type(/Ex-works rate/, '270');
    fireEvent.click(screen.getByRole('button', { name: /Put it on the board/ }));
    expect(await screen.findByText(/Enter the landing cost per box/)).toBeInTheDocument();
    expect(proxyCreateListing).not.toHaveBeenCalled();
  });

  it('a different pack is worked out over its own units in a box', async () => {
    vi.mocked(getSellerFile).mockResolvedValue({
      sellerId: 's1',
      counterpartyId: 'c1',
      firm: 'Madhya Bharat Agro',
      catalogue: [catalogue(10.5)],
    } as never);
    await openForm();
    choose(/Ex-works/);
    type(/Ex-works rate/, '100');
    type(/Landing cost per box/, '10');
    // 10.00 ÷ 10.5 = 0.952… a unit, rounded to 0.95 → ₹100.95
    expect(screen.getByRole('status', { name: 'Landing rate' })).toHaveTextContent(
      '₹100.95 per unit',
    );
    expect(
      within(screen.getByRole('status', { name: 'Landing rate' })).getByText(/10.5 units/),
    ).toBeInTheDocument();
  });
});
