import os
import sys
import time
import socket
import subprocess
import uvicorn


def free_port(port: int = 8000):
    """Checks if port 8000 is occupied by a foreign or orphaned process and frees it."""
    if sys.platform == "win32":
        try:
            # Query netstat for listening processes on port
            cmd = f'netstat -ano | findstr :{port}'
            output = subprocess.check_output(cmd, shell=True, text=True, stderr=subprocess.DEVNULL)
            current_pid = os.getpid()
            for line in output.strip().splitlines():
                parts = line.split()
                if len(parts) >= 5 and "LISTENING" in parts:
                    pid = int(parts[-1])
                    if pid != current_pid and pid > 0:
                        try:
                            # Terminate foreign/stray process
                            subprocess.run(f"taskkill /F /PID {pid}", shell=True, capture_output=True)
                            print(f"[Sightloom] Freed port {port} from orphaned process (PID {pid})")
                            time.sleep(0.5)
                        except Exception:
                            pass
        except Exception:
            pass


def main():
    port = int(os.environ.get("PORT", 8000))
    host = os.environ.get("HOST", "0.0.0.0")
    
    print("=" * 60)
    print(" SIGHTLOOM BACKEND INITIALIZATION")
    print(f" Target: http://127.0.0.1:{port} (host: {host})")
    print("=" * 60)

    free_port(port)

    uvicorn.run(
        "app.main:app",
        host=host,
        port=port,
        reload=True
    )


if __name__ == "__main__":
    main()
