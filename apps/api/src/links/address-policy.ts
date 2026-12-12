import ipaddr from 'ipaddr.js';
import { lookup } from 'node:dns/promises';

// Polityka adresów dla pobierania metadanych linków (ochrona SSRF, pkt 9 specyfikacji, D-73).
// Dozwolone są wyłącznie publiczne adresy unicast (ipaddr.js range() === 'unicast'), więc
// blokowane są m.in.: loopback, sieci prywatne, link-local (w tym metadata chmury
// 169.254.169.254), CGNAT (100.64/10), multicast, zarezerwowane, unique-local IPv6 (fd00::/8,
// także fd00:ec2::254), IPv4 zmapowane w IPv6 (::ffff:a.b.c.d sprawdzane jako IPv4), NAT64
// (64:ff9b::/96), 6to4 (2002::/16), Teredo. Porty: tylko 80 i 443.
//
// Polityka jest wstrzykiwana (token LINK_FETCH_POLICY): testy przepuszczają jeden port
// lokalnego serwera; produkcja nie ma zmiennej środowiskowej otwierającej adresy wewnętrzne.

export interface LinkFetchPolicy {
  /** Adres IP (bez nawiasów, bez strefy), z którym wolno się połączyć. */
  isAllowedAddress(ip: string): boolean;
  /** Dozwolone porty (po uwzględnieniu domyślnych 80/443). */
  readonly allowedPorts: ReadonlySet<number>;
}

export const LINK_FETCH_POLICY = Symbol('LINK_FETCH_POLICY');

export interface ResolvedAddress {
  readonly address: string;
  readonly family: 4 | 6;
}

/** Rozwiązywanie nazw (wstrzykiwane w testach, np. symulacja DNS rebinding). */
export type Resolver = (hostname: string) => Promise<readonly ResolvedAddress[]>;

export const systemResolver: Resolver = async (hostname) =>
  (await lookup(hostname, { all: true, verbatim: true })).map((a) => ({
    address: a.address,
    family: a.family === 6 ? 6 : 4,
  }));

/** Publiczny adres unicast (IPv4 zmapowane w IPv6 oceniane jako IPv4). */
export function isPublicAddress(ip: string): boolean {
  if (!ipaddr.isValid(ip)) return false; // także adresy ze strefą (fe80::1%eth0)
  const addr = ipaddr.process(ip);
  return addr.range() === 'unicast';
}

export const DEFAULT_LINK_POLICY: LinkFetchPolicy = {
  isAllowedAddress: isPublicAddress,
  allowedPorts: new Set([80, 443]),
};
