#!/bin/bash
echo "=== KantinKu EC2 Linux Check ==="
echo "Hostname : $(hostname)"
echo "OS       : $(grep PRETTY_NAME /etc/os-release | cut -d= -f2)"
echo "Uptime   : $(uptime -p)"
echo "Disk     :"
df -h /
echo "Memory   :"
free -h
