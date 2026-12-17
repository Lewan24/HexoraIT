"""Synchronize HexoraIT's Compose IP rules with the public Linux ingress host."""
import argparse
import ipaddress
import subprocess
import sys
import time

QUERY = """
SELECT "Address", coalesce(ceil(extract(epoch FROM ("Until" - now())))::bigint, 0)
FROM "IpRules" WHERE NOT "Trusted" AND ("Until" IS NULL OR "Until" > now())
ORDER BY "Address";
"""


def read(*command):
    return subprocess.check_output(command, text=True, timeout=15).strip()


def rules(rows, protected, ports):
    groups = {4: [], 6: []}
    for line in rows.splitlines():
        value, seconds = line.split('|')
        if '%' in value:
            raise ValueError('Scoped addresses are unsupported')
        ip = ipaddress.ip_address(value)
        if ip in protected:
            continue
        ttl = int(seconds)
        groups[ip.version].append(f'{ip} timeout {ttl}s' if ttl else str(ip))

    # A single atomic batch, scoped to our own table. Before Docker DNAT.
    table = 'inet hexorait'
    lines = [f'add table {table}', f'delete table {table}', f'add table {table}',
             f'add chain {table} ingress {{ type filter hook prerouting priority -150; policy accept; }}']
    for version, elements in groups.items():
        name = f'blocked{version}'
        family = 'ip' if version == 4 else 'ip6'
        lines.append(f'add set {table} {name} {{ type ipv{version}_addr; flags timeout; }}')
        if elements:
            lines.append(f'add element {table} {name} {{ ' + ', '.join(elements) + ' }')
        lines.append(f'add rule {table} ingress fib daddr type local {family} saddr @{name} meta l4proto {{ tcp, udp }} '
                     + 'th dport { ' + ', '.join(map(str, ports)) + ' } drop')
    return '\n'.join(lines) + '\n'


def snapshot(args):
    addresses = read('docker', 'exec', args.api, 'printenv', 'Security__TrustedIps')
    protected = set()
    for value in addresses.split(','):
        if value.strip():
            ip = ipaddress.ip_address(value.strip())
            protected.add(getattr(ip, 'ipv4_mapped', None) or ip)
    rows = read('docker', 'exec', args.db, 'sh', '-ec',
                'exec psql -XAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$1"', 'sh', QUERY)
    return rules(rows, protected, args.ports)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('api', help='API container name')
    parser.add_argument('db', help='PostgreSQL container name')
    parser.add_argument('--ports', type=int, nargs='+', default=[80, 443])
    parser.add_argument('--apply', action='store_true', help='Keep synchronizing. Default prints a preview only.')
    args = parser.parse_args()
    if not all(1 <= port <= 65535 for port in args.ports):
        parser.error('Invalid public port')
    if not args.apply:
        print(snapshot(args), end='')
        sys.exit()
    while True:
        try:
            subprocess.run(['nft', '-f', '-'], input=snapshot(args), text=True, check=True, timeout=15)
        except (ValueError, OSError, subprocess.SubprocessError) as error:
            print(f'Firewall sync failed: {error}', file=sys.stderr, flush=True)
        time.sleep(5)
