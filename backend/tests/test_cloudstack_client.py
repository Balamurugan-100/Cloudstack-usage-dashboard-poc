import unittest

from app.cloudstack_client import CloudStackClient


class RecordingCloudStackClient(CloudStackClient):
    def __init__(self):
        self.volume_filters = []

    def list_vms(self, **filters):
        return {"vms": filters}

    def list_volumes(self, **filters):
        self.volume_filters.append(filters)
        return {"volumes": filters}

    def list_usage_records(self, **filters):
        return {"usage": filters}


class CloudStackClientDetailsTests(unittest.TestCase):
    def test_domain_details_fetches_volumes_for_the_domain(self):
        client = RecordingCloudStackClient()

        details = client.get_domain_details("domain-123")

        self.assertEqual(client.volume_filters, [{"domainid": "domain-123"}])
        self.assertEqual(details["volumes"], {"volumes": {"domainid": "domain-123"}})

    def test_vm_details_fetches_volumes_for_the_vm(self):
        client = RecordingCloudStackClient()

        details = client.get_vm_details("vm-123")

        self.assertEqual(client.volume_filters, [{"virtualmachineid": "vm-123"}])
        self.assertEqual(details["volumes"], {"volumes": {"virtualmachineid": "vm-123"}})


if __name__ == "__main__":
    unittest.main()
