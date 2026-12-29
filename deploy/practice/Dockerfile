# Runs the virtual machine of scripts/practice.ts: a server to practise on, which cannot reach the computer it runs on.
FROM debian:13
RUN apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -qy --no-install-recommends qemu-system-x86 qemu-utils genisoimage iproute2 iptables && rm -rf /var/lib/apt/lists/*
COPY run.sh /run.sh
CMD ["/bin/bash", "/run.sh"]
