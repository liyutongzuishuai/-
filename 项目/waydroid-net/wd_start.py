import os, sys
sys.path.insert(0, '/usr/lib/waydroid')
os.environ.setdefault('DBUS_SYSTEM_BUS_ADDRESS', 'unix:path=/run/dbus/system_bus_socket')
import dbus, copy
import tools.config

session = copy.copy(tools.config.session_defaults)
bus = dbus.SystemBus()
dbus_obj = bus.get_object("org.freedesktop.DBus", "/org/freedesktop/DBus")
dbus_iface = dbus.Interface(dbus_obj, "org.freedesktop.DBus")
pid = dbus_iface.GetConnectionUnixProcessID(bus.get_unique_name())
session["pid"] = str(pid)

intf = dbus.Interface(bus.get_object("id.waydro.Container", "/ContainerManager"), "id.waydro.ContainerManager")
try:
    intf.Start(session)
    print("Start OK")
except Exception as e:
    print("ERR", str(e).splitlines()[-1])
