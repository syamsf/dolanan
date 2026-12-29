#!/bin/bash
# In the container: a network of its own for the machine, whose every port answers at the container's address, and the machine itself.
set -euo pipefail
ip tuntap add tap0 mode tap
ip addr add 10.77.0.1/24 dev tap0
ip link set tap0 up
iptables -t nat -A PREROUTING -i eth0 -j DNAT --to-destination 10.77.0.2
iptables -t nat -A POSTROUTING -s 10.77.0.0/24 -o eth0 -j MASQUERADE
cd /vm
[ -f disk.qcow2 ] || qemu-img create -q -f qcow2 -b /images/base.qcow2 -F qcow2 disk.qcow2 20G
genisoimage -quiet -o seed.iso -V cidata -J -r -graft-points user-data=/seed/user-data meta-data=/seed/meta-data network-config=/seed/network-config
exec qemu-system-x86_64 -enable-kvm -cpu host -smp "${CPUS:-2}" -m "${MEMORY:-2048}" -display none -serial file:/vm/console.log \
  -drive file=disk.qcow2,if=virtio,discard=unmap -drive file=seed.iso,if=virtio,format=raw,readonly=on \
  -netdev tap,id=n,ifname=tap0,script=no,downscript=no -device virtio-net-pci,netdev=n,mac=52:54:00:77:00:02 -device virtio-rng-pci
