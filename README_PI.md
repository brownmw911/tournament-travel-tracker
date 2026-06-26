# Raspberry Pi Shared Hosting

This version can run as a shared home-network app. The Raspberry Pi serves the web page and stores shared data on the Pi.

## Install Node.js on the Pi

```bash
sudo apt update
sudo apt install nodejs
```

## Copy the app to the Pi

Copy this whole folder to the Pi, for example:

```text
/home/pi/travel-tracker
```

## Start the app

```bash
cd /home/pi/travel-tracker
node server.js
```

Then open this from any browser on your home network:

```text
http://PI_IP_ADDRESS:8080
```

Find the Pi IP address with:

```bash
hostname -I
```

## Shared data files

The server stores shared data here:

```text
data/travel-data.json
data/receipts.json
data/receipt-files/
```

Back up the `data` folder to back up tournaments, reservations, and receipts.

## Optional: run on port 80

Port 8080 avoids admin permissions. If you want the app at `http://PI_IP_ADDRESS`, run it behind Nginx or set up a systemd service with a reverse proxy.
